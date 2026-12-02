import React, { useEffect, useRef, useState } from 'react';
import { BookPlus } from 'lucide-react';
import { cleanSelectedWord, extractContainingSentence } from '../../utils/vocabSelection';
import { QuickAddVocabDraft } from './QuickAddVocabModal';

interface HighlightVocabContainerProps {
  enabled: boolean;
  children: React.ReactNode;
  onRequestQuickAdd: (draft: QuickAddVocabDraft) => void;
  className?: string;
}

interface FloatingPopoverState {
  top: number;
  left: number;
  word: string;
  exampleSentence: string;
  sourceLabel?: string;
}

export const HighlightVocabContainer: React.FC<HighlightVocabContainerProps> = ({
  enabled,
  children,
  onRequestQuickAdd,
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

    // Bỏ qua nếu đang chọn bên trong input/textarea/button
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

    // Lấy câu văn xung quanh từ node gần nhất có nội dung
    const blockEl =
      startEl?.closest('[data-vocab-context], p, div, li, span') ?? startEl;
    const surroundingText =
      blockEl?.getAttribute('data-vocab-context') ||
      blockEl?.textContent ||
      cleanedWord;
    const sourceLabel =
      startEl?.closest('[data-vocab-source]')?.getAttribute('data-vocab-source') ||
      undefined;

    const exampleSentence = extractContainingSentence(surroundingText, cleanedWord);
    const clampedLeft = Math.min(
      Math.max(80, rect.left + rect.width / 2),
      window.innerWidth - 90
    );
    const top = Math.max(12, rect.top - 42);

    setPopover({
      top,
      left: clampedLeft,
      word: cleanedWord,
      exampleSentence,
      sourceLabel,
    });
  };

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
          className="bg-slate-900 text-white rounded-xl shadow-lg border border-slate-700 px-1.5 py-1 flex items-center gap-1 animate-in fade-in duration-100"
        >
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
            <span>+ Lưu từ vựng</span>
          </button>
        </div>
      ) : null}
    </div>
  );
};
