import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  GripVertical,
  Plus,
  RotateCcw,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { speakEnglishWord } from '../../utils/vocabStudy';

export const UNIFIED_MATCH_STYLES_CSS = `
  @keyframes matchTileShake {
    0%, 100% { transform: translateX(0); }
    20% { transform: translateX(-6px); }
    40% { transform: translateX(6px); }
    60% { transform: translateX(-4px); }
    80% { transform: translateX(4px); }
  }
  @keyframes penaltyFloatUp {
    0% { opacity: 1; transform: translateY(0) scale(1); }
    100% { opacity: 0; transform: translateY(-18px) scale(1.1); }
  }
`;

export const MATCH_PAIR_COLORS = [
  'bg-indigo-50 text-indigo-950 border-indigo-300',
  'bg-emerald-50 text-emerald-950 border-emerald-300',
  'bg-amber-50 text-amber-950 border-amber-300',
  'bg-sky-50 text-sky-950 border-sky-300',
  'bg-rose-50 text-rose-950 border-rose-300',
  'bg-violet-50 text-violet-950 border-violet-300',
];

interface InteractiveMatchTileProps {
  tileId: string;
  draggable?: boolean;
  disabled?: boolean;
  isSelected?: boolean;
  isDropTarget?: boolean;
  isSuccess?: boolean;
  isWrong?: boolean;
  badgeText?: string;
  badgeClassName?: string;
  stateClassName?: string;
  className?: string;
  showGrip?: boolean;
  onSelect?: () => void;
  onDragStartTile?: (tileId: string) => void;
  onDragEndTile?: () => void;
  onDragOverTile?: (tileId: string) => void;
  onDragLeaveTile?: (tileId: string) => void;
  onDropTile?: (sourceTileId: string, targetTileId: string) => void;
  children: React.ReactNode;
}

/**
 * Thẻ ghép cặp thống nhất giữa Vocabulary Match Arcade và Đọc mở rộng Matching:
 * hỗ trợ click chọn 2 bước, kéo-thả 2 chiều, trạng thái highlight/rung/đúng/sai nhất quán.
 */
export const InteractiveMatchTile: React.FC<InteractiveMatchTileProps> = ({
  tileId,
  draggable = false,
  disabled = false,
  isSelected = false,
  isDropTarget = false,
  isSuccess = false,
  isWrong = false,
  badgeText,
  badgeClassName = 'bg-indigo-100 text-indigo-700',
  stateClassName,
  className = '',
  showGrip = true,
  onSelect,
  onDragStartTile,
  onDragEndTile,
  onDragOverTile,
  onDragLeaveTile,
  onDropTile,
  children,
}) => {
  let borderStyle =
    stateClassName ??
    'bg-white border-2 border-slate-200 hover:border-indigo-300 text-slate-900';

  if (isSuccess) {
    borderStyle = 'bg-emerald-100 border-2 border-emerald-500 text-emerald-950';
  } else if (isWrong) {
    borderStyle = 'bg-rose-100 border-2 border-rose-500 text-rose-950';
  } else if (isSelected || isDropTarget) {
    borderStyle =
      'bg-indigo-50 border-2 border-indigo-600 text-indigo-950 shadow-sm ring-2 ring-indigo-200';
  }

  return (
    <div
      role={disabled ? undefined : 'button'}
      tabIndex={disabled ? undefined : 0}
      draggable={draggable && !disabled}
      onClick={() => {
        if (!disabled) onSelect?.();
      }}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect?.();
        }
      }}
      onDragStart={(e) => {
        if (!draggable || disabled) return;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', tileId);
        onDragStartTile?.(tileId);
      }}
      onDragEnd={() => {
        onDragEndTile?.();
      }}
      onDragOver={(e) => {
        if (!draggable || disabled) return;
        e.preventDefault();
        onDragOverTile?.(tileId);
      }}
      onDragLeave={() => {
        onDragLeaveTile?.(tileId);
      }}
      onDrop={(e) => {
        if (!draggable || disabled) return;
        e.preventDefault();
        const sourceId = e.dataTransfer.getData('text/plain');
        onDropTile?.(sourceId, tileId);
      }}
      style={isWrong ? { animation: 'matchTileShake 0.4s ease-in-out' } : undefined}
      className={`relative rounded-2xl transition-all select-none ${
        disabled ? '' : 'cursor-pointer'
      } ${borderStyle} ${className}`}
    >
      {badgeText ? (
        <span
          className={`absolute top-2 left-2 px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider ${badgeClassName}`}
        >
          {badgeText}
        </span>
      ) : null}

      {showGrip && draggable && !disabled ? (
        <GripVertical className="w-3.5 h-3.5 text-slate-300 absolute top-2 right-2 pointer-events-none" />
      ) : null}

      {children}
    </div>
  );
};

export interface ReadingMatchingPairItem {
  id: string;
  text: string;
}

interface UnifiedReadingMatchingBoardProps {
  leftItems: ReadingMatchingPairItem[];
  rightItems: ReadingMatchingPairItem[];
  value: Record<string, string>;
  answerKey?: Record<string, string>;
  interactive: boolean;
  isReview: boolean;
  hasKey: boolean;
  opinionOnly?: boolean;
  onChange?: (next: Record<string, string>) => void;
  onQuickSaveWord?: (draft: { word: string; meaning: string }) => void;
}

function isShortEnglishVocabTerm(raw: string): boolean {
  const cleaned = String(raw ?? '')
    .replace(/^\d+[.)]\s*/, '')
    .trim();
  if (!cleaned || cleaned.length > 42) return false;
  const words = cleaned.split(/\s+/).filter(Boolean);
  return words.length >= 1 && words.length <= 4 && /[a-zA-Z]/.test(cleaned);
}

/**
 * Giao diện bài tập Matching cho Đọc mở rộng được chuẩn hóa từ thiết kế thẻ VocabMatchGame:
 * kéo-thả 2 chiều Trái ↔ Phải hoặc chạm chọn nối cặp + nút nghe từ ngắn + đối chiếu đáp án chi tiết.
 */
export const UnifiedReadingMatchingBoard: React.FC<UnifiedReadingMatchingBoardProps> = ({
  leftItems,
  rightItems,
  value,
  answerKey = {},
  interactive,
  isReview,
  hasKey,
  opinionOnly = false,
  onChange,
  onQuickSaveWord,
}) => {
  const [selectedTile, setSelectedTile] = useState<{ side: 'left' | 'right'; id: string } | null>(
    null
  );
  const [draggedTile, setDraggedTile] = useState<{ side: 'left' | 'right'; id: string } | null>(
    null
  );
  const [dropHoverId, setDropHoverId] = useState<string | null>(null);
  const [flashLeftId, setFlashLeftId] = useState<string | null>(null);

  const rightById = useMemo(
    () => new Map(rightItems.map((r) => [r.id, r])),
    [rightItems]
  );

  const leftIdxByRightId = useMemo(() => {
    const map = new Map<string, number>();
    leftItems.forEach((li, idx) => {
      const rId = value[li.id];
      if (rId) map.set(rId, idx);
    });
    return map;
  }, [leftItems, value]);

  const pairedCount = useMemo(
    () => leftItems.filter((li) => Boolean(value[li.id])).length,
    [leftItems, value]
  );

  const commitPair = (leftId: string, rightId: string) => {
    if (!interactive || !onChange) return;
    const next = { ...value };
    if (!rightId) {
      delete next[leftId];
    } else {
      for (const [k, v] of Object.entries(next)) {
        if (v === rightId && k !== leftId) {
          delete next[k];
        }
      }
      next[leftId] = rightId;
      setFlashLeftId(leftId);
      window.setTimeout(() => {
        setFlashLeftId((cur) => (cur === leftId ? null : cur));
      }, 280);
    }
    onChange(next);
    setSelectedTile(null);
  };

  const handleCardSelect = (side: 'left' | 'right', id: string) => {
    if (!interactive) return;
    if (!selectedTile) {
      setSelectedTile({ side, id });
      return;
    }
    if (selectedTile.side === side && selectedTile.id === id) {
      setSelectedTile(null);
      return;
    }
    if (selectedTile.side === side) {
      setSelectedTile({ side, id });
      return;
    }
    const leftId = side === 'left' ? id : selectedTile.id;
    const rightId = side === 'right' ? id : selectedTile.id;
    commitPair(leftId, rightId);
  };

  const parseTileToken = (
    raw: string
  ): { side: 'left' | 'right'; id: string } | null => {
    if (raw.startsWith('L:')) return { side: 'left', id: raw.slice(2) };
    if (raw.startsWith('R:')) return { side: 'right', id: raw.slice(2) };
    return null;
  };

  return (
    <div className="space-y-3">
      <style>{UNIFIED_MATCH_STYLES_CSS}</style>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-0.5">
        <span>
          {interactive
            ? 'Mẹo: Kéo thả thẻ bên này chồng lên thẻ tương ứng HOẶC chạm chọn 2 thẻ để nối cặp.'
            : 'Kết quả ghép cặp bên dưới:'}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-full tabular-nums">
            Đã ghép: {pairedCount}/{leftItems.length} cặp
          </span>
          {interactive && pairedCount > 0 && onChange ? (
            <button
              type="button"
              onClick={() => {
                onChange({});
                setSelectedTile(null);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-600"
              title="Xóa toàn bộ các cặp đang nối"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Làm lại</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {/* Left Column */}
        <div className="space-y-2.5">
          {leftItems.map((li, idx) => {
            const pairedRightId = value[li.id] ?? '';
            const expectedRightId = answerKey[li.id];
            const isSelected =
              selectedTile?.side === 'left' && selectedTile.id === li.id;
            const tileToken = `L:${li.id}`;
            const isDropTarget =
              dropHoverId === tileToken && draggedTile?.side === 'right';

            const showReviewState = isReview && hasKey && !opinionOnly;
            const isCorrect = showReviewState && pairedRightId === expectedRightId;
            const expectedRightObj = expectedRightId
              ? rightById.get(expectedRightId)
              : undefined;
            const pairedRightObj = pairedRightId ? rightById.get(pairedRightId) : undefined;
            const shortTerm = isShortEnglishVocabTerm(li.text);

            let cardStateClass =
              'bg-white border-2 border-slate-200 hover:border-indigo-300 text-slate-900';
            if (showReviewState) {
              cardStateClass = isCorrect
                ? 'bg-emerald-50 border-2 border-emerald-400 text-emerald-950'
                : 'bg-rose-50 border-2 border-rose-400 text-rose-950';
            } else if (pairedRightId) {
              cardStateClass = `border-2 ${MATCH_PAIR_COLORS[idx % MATCH_PAIR_COLORS.length]}`;
            }

            return (
              <InteractiveMatchTile
                key={li.id}
                tileId={tileToken}
                draggable={interactive}
                disabled={!interactive}
                isSelected={isSelected}
                isDropTarget={isDropTarget}
                isSuccess={flashLeftId === li.id}
                stateClassName={cardStateClass}
                showGrip={interactive}
                onSelect={() => handleCardSelect('left', li.id)}
                onDragStartTile={(tok) => setDraggedTile(parseTileToken(tok))}
                onDragEndTile={() => {
                  setDraggedTile(null);
                  setDropHoverId(null);
                }}
                onDragOverTile={(tok) => {
                  if (draggedTile?.side === 'right') setDropHoverId(tok);
                }}
                onDragLeaveTile={(tok) => {
                  if (dropHoverId === tok) setDropHoverId(null);
                }}
                onDropTile={(rawSource) => {
                  setDropHoverId(null);
                  const src = parseTileToken(rawSource) ?? draggedTile;
                  setDraggedTile(null);
                  if (src?.side === 'right') {
                    commitPair(li.id, src.id);
                  }
                }}
                className="p-3.5 pr-7 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-xs font-extrabold text-slate-900 shrink-0 tabular-nums">
                      {li.id}
                    </span>
                    <div className="text-xs sm:text-sm font-semibold leading-snug break-words">
                      {li.text}
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {shortTerm ? (
                      <button
                        type="button"
                        onClick={() => void speakEnglishWord(li.text)}
                        className="p-1 rounded-full hover:bg-indigo-100 text-indigo-600"
                        title="Nghe phát âm"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    ) : null}

                    <select
                      disabled={!interactive}
                      value={pairedRightId}
                      onChange={(e) => commitPair(li.id, e.target.value)}
                      className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-extrabold text-slate-900"
                      aria-label={`Chọn cặp cho mục ${li.id}`}
                    >
                      <option value="">—</option>
                      {rightItems.map((ri) => (
                        <option key={ri.id} value={ri.id}>
                          {ri.id}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Paired pill + Unlink */}
                {pairedRightId ? (
                  <div
                    className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] bg-white/80 rounded-lg px-2.5 py-1 border border-slate-200/80"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="font-bold text-slate-800 truncate">
                      Đang nối với <b>({pairedRightId})</b>
                      {pairedRightObj ? ` — ${pairedRightObj.text}` : ''}
                    </span>
                    {interactive ? (
                      <button
                        type="button"
                        onClick={() => commitPair(li.id, '')}
                        className="inline-flex items-center gap-0.5 text-rose-600 hover:text-rose-800 font-bold shrink-0"
                        title="Gỡ cặp nối này"
                      >
                        <X className="w-3 h-3" />
                        <span>Gỡ</span>
                      </button>
                    ) : null}
                  </div>
                ) : null}

                {/* Explicit Review Breakdown: Student Choice vs Correct Key */}
                {showReviewState ? (
                  <div
                    className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {isCorrect ? (
                      <span className="inline-flex items-center gap-1 font-extrabold text-emerald-800">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Chính xác ({pairedRightId})</span>
                      </span>
                    ) : (
                      <div className="space-y-0.5 text-rose-800">
                        <div className="inline-flex items-center gap-1 font-bold">
                          <XCircle className="w-3.5 h-3.5 text-rose-600" />
                          <span>
                            Em chọn: {pairedRightId ? `(${pairedRightId})` : 'Chưa nối'}
                          </span>
                        </div>
                        {expectedRightId ? (
                          <div className="font-extrabold text-emerald-800 bg-emerald-100/90 px-2 py-0.5 rounded-md">
                            ✓ Đáp án đúng: ({expectedRightId})
                            {expectedRightObj ? ` — ${expectedRightObj.text}` : ''}
                          </div>
                        ) : null}
                      </div>
                    )}

                    {onQuickSaveWord && shortTerm ? (
                      <button
                        type="button"
                        onClick={() =>
                          onQuickSaveWord({
                            word: li.text.replace(/^\d+[.)]\s*/, '').trim(),
                            meaning:
                              expectedRightObj?.text ?? pairedRightObj?.text ?? '',
                          })
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[10px] font-bold text-indigo-700"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Lưu SRS</span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </InteractiveMatchTile>
            );
          })}
        </div>

        {/* Right Column */}
        <div className="space-y-2.5">
          {rightItems.map((ri) => {
            const matchedLeftIdx = leftIdxByRightId.get(ri.id);
            const matchedLeftItem =
              matchedLeftIdx !== undefined ? leftItems[matchedLeftIdx] : undefined;
            const isSelected =
              selectedTile?.side === 'right' && selectedTile.id === ri.id;
            const tileToken = `R:${ri.id}`;
            const isDropTarget =
              dropHoverId === tileToken && draggedTile?.side === 'left';

            const cardStateClass =
              matchedLeftIdx !== undefined
                ? `border-2 ${MATCH_PAIR_COLORS[matchedLeftIdx % MATCH_PAIR_COLORS.length]}`
                : 'bg-slate-50/90 border-2 border-slate-200 hover:border-indigo-300 text-slate-900';

            return (
              <InteractiveMatchTile
                key={ri.id}
                tileId={tileToken}
                draggable={interactive}
                disabled={!interactive}
                isSelected={isSelected}
                isDropTarget={isDropTarget}
                isSuccess={
                  Boolean(flashLeftId) &&
                  matchedLeftItem !== undefined &&
                  flashLeftId === matchedLeftItem.id
                }
                stateClassName={cardStateClass}
                showGrip={interactive}
                onSelect={() => handleCardSelect('right', ri.id)}
                onDragStartTile={(tok) => setDraggedTile(parseTileToken(tok))}
                onDragEndTile={() => {
                  setDraggedTile(null);
                  setDropHoverId(null);
                }}
                onDragOverTile={(tok) => {
                  if (draggedTile?.side === 'left') setDropHoverId(tok);
                }}
                onDragLeaveTile={(tok) => {
                  if (dropHoverId === tok) setDropHoverId(null);
                }}
                onDropTile={(rawSource) => {
                  setDropHoverId(null);
                  const src = parseTileToken(rawSource) ?? draggedTile;
                  setDraggedTile(null);
                  if (src?.side === 'left') {
                    commitPair(src.id, ri.id);
                  }
                }}
                className="p-3.5 pr-7"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-xs font-extrabold text-slate-900 shrink-0">
                      {ri.id}
                    </span>
                    <span className="text-xs sm:text-sm font-medium leading-snug break-words">
                      {ri.text}
                    </span>
                  </div>
                  {matchedLeftItem ? (
                    <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-extrabold text-slate-700 shrink-0">
                      ↔ {matchedLeftItem.id}
                    </span>
                  ) : null}
                </div>
              </InteractiveMatchTile>
            );
          })}
        </div>
      </div>
    </div>
  );
};
