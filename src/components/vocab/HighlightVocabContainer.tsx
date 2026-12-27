import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BookPlus, Check, ChevronDown, GitCompareArrows, MessageSquarePlus, MoreHorizontal, PenLine, RotateCcw, X } from 'lucide-react';
import { ChunkHighlightColor, QuestionChunkHighlight } from '../../types';
import { CHUNK_PALETTE } from '../../utils/chunking';
import { cleanSelectedWord, extractContainingSentence } from '../../utils/vocabSelection';
import './selectionToolbar.css';
import type { ParaphraseEvidence } from '../paraphrase/QuickParaphraseExtractorDrawer';
import type { QuickAddVocabDraft } from './QuickAddVocabModal';

const Extractor = React.lazy(() => import('../paraphrase/QuickParaphraseExtractorDrawer')
  .then(m => ({ default: m.QuickParaphraseExtractorDrawer })));

export interface ReadingAnswerSelectionAction {
  activityId: string;
  itemKey: string;
  selectedText: string;
  startOffset: number;
  endOffset: number;
  mode: 'replace' | 'open_editor' | 'comment' | 'paraphrase' | 'toggle_redo';
  replacement?: string;
}

interface HighlightVocabContainerProps {
  enabled: boolean;
  children: React.ReactNode;
  onRequestQuickAdd: (draft: QuickAddVocabDraft) => void;
  onReadingAnswerSelection?: (action: ReadingAnswerSelectionAction) => void;
  onAddChunkHighlight?: (
    questionId: string,
    highlight: Omit<QuestionChunkHighlight, 'id'>
  ) => void;
  allowRedo?: boolean;
  paraphraseEvidence?: ParaphraseEvidence;
  buttonLabel?: string;
  className?: string;
}

interface FloatingPopoverState {
  top: number;
  bottom: number;
  left: number;
  word: string;
  rawSelectedText: string;
  exampleSentence: string;
  sourceLabel?: string;
  answerTarget?: {
    activityId: string;
    itemKey: string;
    startOffset: number;
    endOffset: number;
  };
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
  onReadingAnswerSelection,
  onAddChunkHighlight,
  allowRedo = true,
  paraphraseEvidence,
  buttonLabel = '+ Lưu từ vựng',
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [popover, setPopover] = useState<FloatingPopoverState | null>(null);
  const [pair, setPair] = useState<ParaphraseEvidence>();
  const bar = useRef<HTMLDivElement>(null);
  const [editingPhrase, setEditingPhrase] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [replacementDraft, setReplacementDraft] = useState('');

  const dismiss = () => {
    setPopover(null);
    setEditingPhrase(false);
    setMoreMenuOpen(false);
    setReplacementDraft('');
  };

  useEffect(() => {
    if (!enabled) {
      dismiss();
      return;
    }

    const handleDocMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-vocab-floating-btn="true"]')) return;
      if (containerRef.current && !containerRef.current.contains(target)) {
        dismiss();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && popover) {
        e.preventDefault();
        e.stopPropagation();
        dismiss();
        window.getSelection()?.removeAllRanges();
      }
    };

    const handleScroll = () => {
      if (!editingPhrase) {
        dismiss();
      }
    };

    document.addEventListener('mousedown', handleDocMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleDocMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [enabled, popover, editingPhrase]);

  useLayoutEffect(() => {
    const el = bar.current;
    if (!el || !popover) return;
    const position = () => {
      const halfWidth = el.offsetWidth / 2;
      const x = Math.max(halfWidth + 8, Math.min(window.innerWidth - halfWidth - 8, popover.left));
      const above = popover.top - el.offsetHeight - 10;
      const below = above < 60;
      const y = below ? Math.min(window.innerHeight - el.offsetHeight - 8, popover.bottom + 10) : above;
      el.style.left = x + 'px';
      el.style.top = Math.max(8, y) + 'px';
      el.dataset.below = String(below);
      el.style.setProperty('--selection-tip-x', Math.min(el.offsetWidth - 16, Math.max(16, popover.left - x + halfWidth)) + 'px');
    };
    position();
    window.addEventListener('resize', position);
    return () => window.removeEventListener('resize', position);
  }, [popover, editingPhrase, moreMenuOpen]);

  if (!enabled) {
    return <div className={className}>{children}</div>;
  }

  const readSelection = (target: HTMLElement | null) => {
    if (target?.closest('[data-vocab-floating-btn], dialog[data-capture-dialog]')) return;

    const container = containerRef.current;
    if (!container) return;

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      if (!editingPhrase) dismiss();
      return;
    }

    const range = selection.getRangeAt(0);
    if (
      !container.contains(range.startContainer) ||
      !container.contains(range.endContainer)
    ) {
      dismiss();
      return;
    }

    const startEl =
      range.startContainer.nodeType === Node.ELEMENT_NODE
        ? (range.startContainer as HTMLElement)
        : range.startContainer.parentElement;
    if (startEl?.closest('input, textarea, select, button')) {
      return;
    }

    const rawSelectedText = selection.toString();
    const cleanedWord = cleanSelectedWord(rawSelectedText);
    if (rawSelectedText.trim().length < 1 || rawSelectedText.length > 160) {
      dismiss();
      return;
    }

    const rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      dismiss();
      return;
    }

    let answerTarget: FloatingPopoverState['answerTarget'];
    if (onReadingAnswerSelection) {
      const answerEl = startEl?.closest('[data-reading-answer="true"]') as HTMLElement | null;
      const activityId = answerEl?.getAttribute('data-activity-id');
      const itemKey = answerEl?.getAttribute('data-item-key');
      if (answerEl && activityId && itemKey && answerEl.contains(range.endContainer)) {
        const offsets = computeSelectionOffsets(answerEl, range);
        if (offsets) {
          answerTarget = {
            activityId,
            itemKey,
            startOffset: offsets.startOffset,
            endOffset: offsets.endOffset,
          };
        }
      }
    }

    // Without a reading answer target, preserve existing minimum word length for vocab popovers.
    if (!answerTarget && (cleanedWord.length < 2 || cleanedWord.length > 80)) {
      dismiss();
      return;
    }

    const blockEl =
      startEl?.closest('[data-vocab-context], [data-reading-answer]') ??
      startEl?.closest('p, li, div') ?? startEl;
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

    // Match the actual occurrence in the selected block, even if the same word appears earlier.
    const before = range.cloneRange();
    if (blockEl) before.setStart(blockEl, 0);
    before.setEnd(range.startContainer, range.startOffset);
    const exampleSentence = extractContainingSentence(
      surroundingText,
      cleanedWord || rawSelectedText.trim(),
      surroundingText === blockEl?.textContent ? before.toString().length : 0
    );
    setEditingPhrase(false);
    setMoreMenuOpen(false);
    setReplacementDraft(rawSelectedText.trim());
    setPopover({
      top: rect.top, bottom: rect.bottom,
      left: rect.left + rect.width / 2,
      word: cleanedWord || rawSelectedText.trim(),
      rawSelectedText: rawSelectedText.trim(),
      exampleSentence,
      sourceLabel,
      answerTarget,
      chunkTarget,
    });
  };

  const applyPhraseReplace = () => {
    if (!popover?.answerTarget || !onReadingAnswerSelection) return;
    onReadingAnswerSelection({
      ...popover.answerTarget,
      selectedText: popover.rawSelectedText,
      mode: 'replace',
      replacement: replacementDraft,
    });
    dismiss();
    window.getSelection()?.removeAllRanges();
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
      onMouseUp={e => readSelection(e.target as HTMLElement)}
      onTouchEnd={e => {
        const target = e.target as HTMLElement;
        window.requestAnimationFrame(() => readSelection(target));
      }}
      onKeyUp={e => { if (e.shiftKey && e.key.startsWith('Arrow')) readSelection(e.target as HTMLElement); }}
      className={`relative ${className}`}
    >
      {children}

      {pair && <React.Suspense fallback={null}><Extractor evidence={pair} onClose={() => setPair(undefined)} /></React.Suspense>}
      {popover ? (
        <div
          data-vocab-floating-btn="true"
          data-testid="reading-selection-bar"
          ref={bar}
          role="group" aria-label="Thao tác với đoạn đã chọn"
          className="fc-selection-tip"
        >
          {popover.answerTarget && onReadingAnswerSelection ? (
            editingPhrase ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  applyPhraseReplace();
                }}
                className="flex flex-wrap items-center gap-1.5 w-full"
              >
                <span className="max-w-[110px] truncate text-xs line-through opacity-75 px-1">
                  {popover.rawSelectedText}
                </span>
                <span aria-hidden="true" className="text-xs opacity-60">→</span>
                <input
                  type="text"
                  autoFocus
                  value={replacementDraft}
                  onChange={(e) => setReplacementDraft(e.target.value)}
                  placeholder="Sửa thành..."
                  aria-label="Cụm từ sửa lại"
                  className="min-w-[130px] flex-1 h-9 rounded-lg bg-white px-2.5 text-xs font-medium text-[var(--fc-study-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fc-explore-gold)]"
                />
                <button
                  type="submit"
                  className="inline-flex h-9 items-center gap-1 rounded-lg bg-fc-success px-2.5 text-xs font-bold text-white hover:brightness-110"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Áp dụng</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onReadingAnswerSelection({
                      ...popover.answerTarget!,
                      selectedText: popover.rawSelectedText,
                      mode: 'open_editor',
                    });
                    dismiss();
                    window.getSelection()?.removeAllRanges();
                  }}
                  className="inline-flex h-9 items-center rounded-lg bg-white/15 px-2 text-xs font-semibold text-white hover:bg-white/25"
                >
                  Sửa cả câu
                </button>
                <button
                  type="button"
                  aria-label="Đóng thanh sửa"
                  onClick={() => {
                    dismiss();
                    window.getSelection()?.removeAllRanges();
                  }}
                  className="inline-flex h-9 w-8 items-center justify-center rounded-lg text-white/75 hover:bg-white/15 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </form>
            ) : (
              <>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setEditingPhrase(true);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-fc-primary px-2.5 text-xs font-bold text-white hover:bg-fc-hover transition-colors whitespace-nowrap"
                >
                  <PenLine className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sửa từ</span>
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onClick={() => {
                    onReadingAnswerSelection({
                      ...popover.answerTarget!,
                      selectedText: popover.rawSelectedText,
                      mode: 'comment',
                    });
                    dismiss();
                    window.getSelection()?.removeAllRanges();
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-2.5 text-xs font-semibold text-white hover:bg-white/25 transition-colors whitespace-nowrap"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Góp ý</span>
                </button>
                {popover.word.length >= 2 && popover.word.length <= 80 ? (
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
                      dismiss();
                      window.getSelection()?.removeAllRanges();
                    }}
                    className="inline-flex h-9 items-center gap-1 rounded-lg bg-white/15 px-2.5 text-xs font-semibold text-white hover:bg-white/25 transition-colors whitespace-nowrap"
                  >
                    <BookPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>SRS</span>
                  </button>
                ) : null}
                <button type="button" onMouseDown={e => e.preventDefault()}
                  className="inline-flex h-9 items-center gap-1 rounded-lg bg-white/15 px-2 text-xs font-semibold hover:bg-white/25"
                  onClick={() => {
                    onReadingAnswerSelection({ ...popover.answerTarget!, selectedText: popover.rawSelectedText, mode: 'paraphrase' });
                    dismiss();
                    window.getSelection()?.removeAllRanges();
                  }}>
                  <GitCompareArrows size={15} /> Paraphrase
                </button>
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Thêm"
                    aria-expanded={moreMenuOpen}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onClick={() => setMoreMenuOpen((v) => !v)}
                    className="inline-flex h-9 items-center gap-1 rounded-lg bg-white/15 px-2 text-xs font-semibold text-white hover:bg-white/25 transition-colors whitespace-nowrap"
                  >
                    <MoreHorizontal className="w-3.5 h-3.5" aria-hidden="true" />

                    <ChevronDown className="w-3 h-3" aria-hidden="true" />
                  </button>
                  {moreMenuOpen ? (
                    <div
                      data-vocab-floating-btn="true"
                      className={`absolute right-0 z-10 w-48 rounded-xl border border-fc-muted bg-fc-rail p-1 shadow-xl space-y-0.5 ${popover.top > window.innerHeight - 120 ? 'bottom-full mb-1' : 'top-full mt-1'}`}
                    >
                      {allowRedo && (
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                          onClick={() => {
                            onReadingAnswerSelection({
                              ...popover.answerTarget!,
                              selectedText: popover.rawSelectedText,
                              mode: 'toggle_redo',
                            });
                            dismiss();
                            window.getSelection()?.removeAllRanges();
                          }}
                          className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-white hover:bg-white/15"
                        >
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Đánh dấu bắt sửa</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                        }}
                        onClick={() => {
                          onReadingAnswerSelection({
                            ...popover.answerTarget!,
                            selectedText: popover.rawSelectedText,
                            mode: 'open_editor',
                          });
                          dismiss();
                          window.getSelection()?.removeAllRanges();
                        }}
                        className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-white hover:bg-white/15"
                      >
                        <PenLine className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Sửa toàn bộ câu</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              </>
            )
          ) : (
            <>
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
                          dismiss();
                          window.getSelection()?.removeAllRanges();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-fc-rail hover:bg-fc-muted text-fc-on-primary rounded-lg transition-colors"
                        title={`Tô màu ${btn.label}`}
                      >
                        <span className={`w-2 h-2 rounded-full ${meta.dotColor}`} />
                        <span>{btn.label}</span>
                      </button>
                    );
                  })}
                  <div className="h-4 w-px bg-fc-muted mx-0.5" />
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
                  dismiss();
                  window.getSelection()?.removeAllRanges();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-fc-primary hover:bg-fc-hover rounded-lg transition-colors"
              >
                <BookPlus className="w-3.5 h-3.5" />
                <span>{buttonLabel}</span>
              </button>
              {paraphraseEvidence && <button type="button" onMouseDown={e => e.preventDefault()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold hover:bg-white/15"
                onClick={() => {
                  setPair({ ...paraphraseEvidence, source: popover.exampleSentence, selectedText: popover.word, examRef: popover.sourceLabel });
                  dismiss();
                  window.getSelection()?.removeAllRanges();
                }}>
                <GitCompareArrows size={15} /> Paraphrase
              </button>}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
};
