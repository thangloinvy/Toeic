import React, { useEffect, useRef, useState } from 'react';
import { BookPlus } from 'lucide-react';
import { ChunkHighlightColor, QuestionChunkHighlight } from '../../types';
import { CHUNK_PALETTE } from '../../utils/chunking';
import { cleanSelectedWord, extractContainingSentence } from '../../utils/vocabSelection';
import { QuickAddVocabDraft } from './QuickAddVocabModal';

interface HighlightVocabContainerProps {
  enabled: boolean;
  children: React.ReactNode;
  onRequestQuickAdd: (draft: QuickAddVocabDraft) => void;
  onAddChunkHighlight?: (
    questionId: string,
    highlight: Omit<QuestionChunkHighlight, 'id'>
  ) => void;
  buttonLabel?: string;
  className?: string;
}

interface FloatingPopoverState {
  top: number;
  left: number;
  word: string;
  exampleSentence: string;
  sourceLabel?: string;
  chunkTarget?: {
    questionId: string;
    targetField: 'question_text' | 'passage_text';
    startOffset: number;
    endOffset: number;
  };
}

function computeSelectionOffsets(
  targetEl: HTMLElement,
  range: Range
): { startOffset: number; endOffset: number } | null {
  const walker = document.createTreeWalker(targetEl, NodeFilter.SHOW_TEXT);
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

  if (startOffset === null || endOffset === null) return null;
  const s = Math.min(startOffset, endOffset);
  const e = Math.max(startOffset, endOffset);
  if (e <= s) return null;
  return { startOffset: s, endOffset: e };
}

export const HighlightVocabContainer: React.FC<HighlightVocabContainerProps> = ({
  enabled,
  children,
  onRequestQuickAdd,
  onAddChunkHighlight,
  buttonLabel = '+ Lưu từ vựng',
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [popover, setPopover] = useState<FloatingPopoverState | null>(null);

  useEffect(() => {
    if (!enabled) {
      setPopover(null);
      return;
    }

    const handleDocMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-vocab-floating-btn="true"]')) return;
      if (containerRef.current && !containerRef.current.contains(target)) {
        setPopover(null);
      }
    };

    const handleScroll = () => {
      setPopover(null);
    };

    document.addEventListener('mousedown', handleDocMouseDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleDocMouseDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [enabled]);

  if (!enabled) {
    return <div className={className}>{children}</div>;
  }

  const handleMouseUp = () => {
    const container = containerRef.current;
    if (!container) return;

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      setPopover(null);
      return;
    }

    const range = selection.getRangeAt(0);
    if (
      !container.contains(range.startContainer) ||
      !container.contains(range.endContainer)
    ) {
      setPopover(null);
      return;
    }

    const startEl =
      range.startContainer.nodeType === Node.ELEMENT_NODE
        ? (range.startContainer as HTMLElement)
        : range.startContainer.parentElement;
    if (startEl?.closest('input, textarea, select, button')) {
      setPopover(null);
      return;
    }

    const cleanedWord = cleanSelectedWord(selection.toString());
    if (cleanedWord.length < 2 || cleanedWord.length > 80) {
      setPopover(null);
      return;
    }

    const rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      setPopover(null);
      return;
    }

    const blockEl =
      startEl?.closest('[data-vocab-context], p, div, li, span') ?? startEl;
    const surroundingText =
      blockEl?.getAttribute('data-vocab-context') ||
      blockEl?.textContent ||
      cleanedWord;
    const sourceLabel =
      startEl?.closest('[data-vocab-source]')?.getAttribute('data-vocab-source') ||
      undefined;

    let chunkTarget: FloatingPopoverState['chunkTarget'];
    if (onAddChunkHighlight) {
      const chunkEl = startEl?.closest('[data-chunk-question-id]') as HTMLElement | null;
      const qId = chunkEl?.getAttribute('data-chunk-question-id');
      const field = chunkEl?.getAttribute('data-chunk-field') as
        | 'question_text'
        | 'passage_text'
        | null;
      if (chunkEl && qId && field && chunkEl.contains(range.endContainer)) {
        const offsets = computeSelectionOffsets(chunkEl, range);
        if (offsets) {
          chunkTarget = {
            questionId: qId,
            targetField: field,
            startOffset: offsets.startOffset,
            endOffset: offsets.endOffset,
          };
        }
      }
    }

    const exampleSentence = extractContainingSentence(surroundingText, cleanedWord);
    const clampedLeft = Math.min(
      Math.max(150, rect.left + rect.width / 2),
      window.innerWidth - 150
    );
    const top = Math.max(12, rect.top - 46);

    setPopover({
      top,
      left: clampedLeft,
      word: cleanedWord,
      exampleSentence,
      sourceLabel,
      chunkTarget,
    });
  };

  const CHUNK_BUTTONS: Array<{ type: ChunkHighlightColor; label: string }> = [
    { type: 'subject', label: 'Chủ ngữ S' },
    { type: 'verb', label: 'Động từ V' },
    { type: 'distractor', label: 'Cụm nhiễu' },
    { type: 'evidence', label: 'Bằng chứng P7' },
  ];

  return (
    <div
      ref={containerRef}
      onMouseUp={handleMouseUp}
      className={`relative ${className}`}
    >
      {children}

      {popover ? (
        <div
          data-vocab-floating-btn="true"
          style={{
            position: 'fixed',
            top: `${popover.top}px`,
            left: `${popover.left}px`,
            transform: 'translateX(-50%)',
            zIndex: 60,
          }}
          className="bg-slate-900 text-white rounded-xl shadow-xl border border-slate-700 px-1.5 py-1 flex flex-wrap items-center gap-1 max-w-[95vw]"
        >
          {popover.chunkTarget && onAddChunkHighlight ? (
            <>
              {CHUNK_BUTTONS.map((btn) => {
                const meta = CHUNK_PALETTE[btn.type];
                return (
                  <button
                    key={btn.type}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onClick={() => {
                      onAddChunkHighlight(popover.chunkTarget!.questionId, {
                        startOffset: popover.chunkTarget!.startOffset,
                        endOffset: popover.chunkTarget!.endOffset,
                        colorType: btn.type,
                        targetField: popover.chunkTarget!.targetField,
                      });
                      setPopover(null);
                      window.getSelection()?.removeAllRanges();
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg transition-colors"
                    title={`Tô màu ${btn.label}`}
                  >
                    <span className={`w-2 h-2 rounded-full ${meta.dotColor}`} />
                    <span>{btn.label}</span>
                  </button>
                );
              })}
              <div className="h-4 w-px bg-slate-700 mx-0.5" />
            </>
          ) : null}

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onClick={() => {
              onRequestQuickAdd({
                word: popover.word,
                example_sentence: popover.exampleSentence,
                source_label: popover.sourceLabel,
              });
              setPopover(null);
              window.getSelection()?.removeAllRanges();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors"
          >
            <BookPlus className="w-3.5 h-3.5" />
            <span>{buttonLabel}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
};
