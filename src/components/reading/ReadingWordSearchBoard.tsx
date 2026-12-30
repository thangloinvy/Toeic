import { useInstructionLanguage } from '../shared/ExerciseInstruction';
import React, { useCallback, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  HelpCircle,
  Plus,
  RotateCcw,
  Sparkles,
  Volume2,
  XCircle,
} from 'lucide-react';
import type { ReadingWordSearchData } from '../../types/reading';
import {
  computeSnappedLineCells,
  doCellPathsMatch,
  type GridCellCoord,
} from '../../utils/vocabGames';
import { buildLetterMaskHint, speakEnglishWord } from '../../utils/vocabStudy';

const PASTEL_CELL_STYLES = [
  'bg-emerald-200 text-emerald-950 border-emerald-400',
  'bg-sky-200 text-sky-950 border-sky-400',
  'bg-amber-200 text-amber-950 border-amber-400',
  'bg-violet-200 text-violet-950 border-violet-400',
  'bg-rose-200 text-rose-950 border-rose-400',
  'bg-teal-200 text-teal-950 border-teal-400',
  'bg-indigo-200 text-indigo-950 border-indigo-400',
  'bg-orange-200 text-orange-950 border-orange-400',
];

interface ReadingWordSearchBoardProps {
  data: ReadingWordSearchData;
  value: string[];
  answerKey?: string[];
  interactive: boolean;
  isReview: boolean;
  hasKey: boolean;
  onChange?: (nextFoundNormalized: string[]) => void;
  onQuickSaveWord?: (draft: { word: string; meaning: string }) => void;
}

export const ReadingWordSearchBoard: React.FC<ReadingWordSearchBoardProps> = ({
  data,
  value,
  answerKey = [],
  interactive,
  isReview,
  hasKey,
  onChange,
  onQuickSaveWord,
}) => {
  const [dragStart, setDragStart] = useState<GridCellCoord | null>(null);
  const [isPointerDown, setIsPointerDown] = useState(false);
  const [hasDraggedAway, setHasDraggedAway] = useState(false);
  const [clickAnchor, setClickAnchor] = useState<GridCellCoord | null>(null);
  const [hoverCell, setHoverCell] = useState<GridCellCoord | null>(null);
  const [wrongFlashCells, setWrongFlashCells] = useState<string[]>([]);
  const { lang, vi, toggle } = useInstructionLanguage();
  const [showMaskedHints, setShowMaskedHints] = useState(false);

  const foundSet = useMemo(
    () => new Set((value ?? []).map((v) => String(v).trim().toUpperCase())),
    [value]
  );

  const keySet = useMemo(
    () =>
      new Set(
        (answerKey.length > 0
          ? answerKey
          : data.words.map((w) => w.normalized)
        ).map((v) => String(v).trim().toUpperCase())
      ),
    [answerKey, data.words]
  );

  const activeStart = isPointerDown ? dragStart : clickAnchor;
  const previewPath = useMemo(() => {
    if (!activeStart) return [];
    const target = hoverCell ?? activeStart;
    return computeSnappedLineCells(activeStart, target, data.size);
  }, [activeStart, hoverCell, data.size]);

  const previewSet = useMemo(
    () => new Set(previewPath.map((c) => `${c.r}-${c.c}`)),
    [previewPath]
  );

  const foundCellColorMap = useMemo(() => {
    const map = new Map<string, number>();
    data.words.forEach((w, idx) => {
      if (!foundSet.has(w.normalized)) return;
      for (const cell of w.cells) {
        map.set(`${cell.r}-${cell.c}`, idx % PASTEL_CELL_STYLES.length);
      }
    });
    return map;
  }, [data.words, foundSet]);

  const missedCellSet = useMemo(() => {
    const set = new Set<string>();
    if (!isReview || !hasKey) return set;
    data.words.forEach((w) => {
      if (keySet.has(w.normalized) && !foundSet.has(w.normalized)) {
        for (const cell of w.cells) {
          set.add(`${cell.r}-${cell.c}`);
        }
      }
    });
    return set;
  }, [isReview, hasKey, data.words, keySet, foundSet]);

  const evaluatePath = useCallback(
    (path: GridCellCoord[]) => {
      if (!interactive || !onChange || path.length < 2) return;
      // Kiểm tra cả khớp đường tọa độ lẫn chuỗi chữ cái thẳng hàng (phòng trường hợp lưới có 2 vị trí hợp lệ)
      const pathForward = path
        .map((c) => data.grid[c.r]?.[c.c] ?? '')
        .join('')
        .toUpperCase();
      const pathReverse = pathForward.split('').reverse().join('');

      const matched = data.words.find(
        (w) =>
          !foundSet.has(w.normalized) &&
          (doCellPathsMatch(path, w.cells) ||
            pathForward === w.normalized ||
            pathReverse === w.normalized)
      );

      if (matched) {
        void speakEnglishWord(matched.word, 0.95);
        const next = Array.from(new Set([...Array.from(foundSet), matched.normalized]));
        onChange(next);
      } else {
        const keys = path.map((c) => `${c.r}-${c.c}`);
        setWrongFlashCells(keys);
        window.setTimeout(() => {
          setWrongFlashCells([]);
        }, 360);
      }
    },
    [interactive, onChange, data.grid, data.words, foundSet]
  );

  const handleCellPointerDown = (
    r: number,
    c: number,
    e: React.PointerEvent
  ) => {
    if (!interactive) return;
    e.preventDefault();
    setIsPointerDown(true);
    setDragStart({ r, c });
    setHoverCell({ r, c });
    setHasDraggedAway(false);
  };

  const handleGridPointerMove = (e: React.PointerEvent) => {
    if (!interactive || (!isPointerDown && !clickAnchor)) return;
    const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const cellEl = el?.closest('[data-rws-cell="true"]') as HTMLElement | null;
    if (!cellEl) return;
    const r = Number(cellEl.dataset.r);
    const c = Number(cellEl.dataset.c);
    if (Number.isNaN(r) || Number.isNaN(c)) return;

    setHoverCell((prev) => (prev && prev.r === r && prev.c === c ? prev : { r, c }));
    if (isPointerDown && dragStart && (dragStart.r !== r || dragStart.c !== c)) {
      setHasDraggedAway(true);
    }
  };

  const handleGridPointerUp = () => {
    if (!interactive || !isPointerDown || !dragStart) return;
    setIsPointerDown(false);

    if (hasDraggedAway && hoverCell) {
      const path = computeSnappedLineCells(dragStart, hoverCell, data.size);
      evaluatePath(path);
      setClickAnchor(null);
      setDragStart(null);
      return;
    }

    if (!clickAnchor) {
      setClickAnchor(dragStart);
    } else if (clickAnchor.r === dragStart.r && clickAnchor.c === dragStart.c) {
      setClickAnchor(null);
    } else {
      const path = computeSnappedLineCells(clickAnchor, dragStart, data.size);
      if (
        path.length >= 2 &&
        path[path.length - 1].r === dragStart.r &&
        path[path.length - 1].c === dragStart.c
      ) {
        evaluatePath(path);
        setClickAnchor(null);
      } else {
        setClickAnchor(dragStart);
      }
    }
    setDragStart(null);
  };

  if (!data?.grid?.length || data.words.length === 0) {
    return (
      <div className="rounded-xl border border-fc-pending/30 bg-fc-pending-bg/70 px-3.5 py-3 text-xs text-fc-pending">
        Ô chữ Word Search chưa có danh sách từ cần tìm. Giáo viên bấm{' '}
        <b>Sửa nội dung bài tập</b> để nhập danh sách từ và tạo bảng tự động.
      </div>
    );
  }

  const foundCount = data.words.filter((w) => foundSet.has(w.normalized)).length;

  return (
    <div className="@container space-y-3">
      {/* Control Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-fc-muted">
          {interactive ? <><span lang={lang}>{vi
            ? `Lưới ${data.size}×${data.size} • Kéo chuột/ngón tay nối chữ hoặc bấm ô đầu rồi ô cuối.`
            : `${data.size}×${data.size} grid · Drag across a word or tap its first and last letters.`}</span>{toggle}</>
            : 'Kết quả Word Search:'}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {interactive ? (
            <button
              type="button"
              onClick={() => setShowMaskedHints((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                showMaskedHints
                  ? 'bg-fc-pending-bg border-fc-pending/30 text-fc-pending'
                  : 'bg-white border-fc-divider text-fc-text hover:bg-fc-workspace'
              }`}
              title="Thử thách tự tìm bằng gợi ý chữ cái đầu"
            >
              {showMaskedHints ? (
                <>
                  <Eye className="w-3 h-3" />
                  <span>Hiện rõ từ</span>
                </>
              ) : (
                <>
                  <HelpCircle className="w-3 h-3" />
                  <span>Thử thách (Ẩn từ)</span>
                </>
              )}
            </button>
          ) : null}

          <span className="px-2.5 py-0.5 rounded-full bg-fc-success-bg border border-fc-success/30 font-bold text-fc-success-ink tabular-nums">
            Đã tìm: {foundCount}/{data.words.length} từ
          </span>

          {interactive && foundCount > 0 && onChange ? (
            <button
              type="button"
              onClick={() => {
                onChange([]);
                setClickAnchor(null);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-fc-divider bg-white hover:bg-fc-workspace text-[11px] font-semibold text-fc-muted"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Làm lại</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 @[660px]:grid-cols-12 gap-4 items-start">
        {/* Letter Grid */}
        <div
          className="@[660px]:col-span-7 bg-white border border-fc-divider rounded-2xl p-3 sm:p-4 shadow-2xs"
          onPointerMove={handleGridPointerMove}
          onPointerUp={handleGridPointerUp}
          onPointerLeave={() => {
            if (isPointerDown) handleGridPointerUp();
          }}
        >
          {clickAnchor ? (
            <div className="mb-2 text-[11px] font-bold text-fc-hover bg-fc-selected border border-fc-selected-border rounded-lg px-2.5 py-1">
              <span lang={lang}>{vi ? 'Đã chọn ô đầu' : 'First letter'} ({clickAnchor.r + 1},{clickAnchor.c + 1}) · {vi
                ? 'Chạm ô cuối để nối từ.' : 'Tap the last letter to select the word.'}</span>
            </div>
          ) : null}

          <div
            className="grid gap-1 mx-auto select-none touch-none max-w-[440px]"
            style={{
              gridTemplateColumns: `repeat(${data.size}, minmax(0, 1fr))`,
            }}
          >
            {data.grid.map((row, r) =>
              row.map((letter, c) => {
                const key = `${r}-${c}`;
                const isWrong = wrongFlashCells.includes(key);
                const isPreview = previewSet.has(key);
                const isAnchor = clickAnchor?.r === r && clickAnchor?.c === c;
                const foundColorIdx = foundCellColorMap.get(key);
                const isMissedCell = missedCellSet.has(key);

                let cellClass =
                  'bg-fc-workspace hover:bg-fc-selected text-fc-text border-fc-divider';
                if (isWrong) {
                  cellClass = 'bg-fc-error text-white border-fc-error scale-95';
                } else if (isPreview || isAnchor) {
                  cellClass =
                    'bg-fc-primary text-white border-fc-hover scale-105 shadow-xs z-10';
                } else if (foundColorIdx !== undefined) {
                  cellClass = `${PASTEL_CELL_STYLES[foundColorIdx]} font-extrabold`;
                } else if (isMissedCell) {
                  cellClass =
                    'bg-sky-100 text-sky-900 border-sky-400 border-dashed font-extrabold';
                }

                return (
                  <div
                    key={key}
                    data-rws-cell="true"
                    data-r={r}
                    data-c={c}
                    onPointerDown={(e) => handleCellPointerDown(r, c, e)}
                    className={`aspect-square rounded-lg border flex items-center justify-center text-xs sm:text-sm font-bold transition-transform ${
                      interactive ? 'cursor-pointer' : 'cursor-default'
                    } ${cellClass}`}
                  >
                    {letter}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Target Word Checklist & Hints */}
        <div className="@[660px]:col-span-5 bg-fc-workspace/70 border border-fc-divider rounded-2xl p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs font-extrabold text-fc-text">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-fc-primary" />
              <span>Từ cần tìm ({data.words.length})</span>
            </span>
          </div>

          <div className="space-y-1.5">
            {data.words.map((w, idx) => {
              const isFound = foundSet.has(w.normalized);
              const isMissedInReview = isReview && hasKey && !isFound;
              const styleClass = isFound
                ? PASTEL_CELL_STYLES[idx % PASTEL_CELL_STYLES.length]
                : isMissedInReview
                  ? 'bg-fc-error-bg border-fc-error/30 text-fc-error'
                  : 'bg-white border-fc-divider text-fc-text';

              const labelText =
                !isFound && !isReview && showMaskedHints
                  ? buildLetterMaskHint(w.word)
                  : w.word;

              return (
                <div
                  key={w.normalized}
                  className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs transition-all ${styleClass}`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 font-extrabold">
                      {isFound ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-fc-success-ink shrink-0" />
                      ) : isMissedInReview ? (
                        <XCircle className="w-3.5 h-3.5 text-fc-error shrink-0" />
                      ) : null}
                      <span className={isFound ? 'line-through decoration-1' : ''}>
                        {labelText}
                      </span>
                    </div>
                    {w.hint ? (
                      <div className="text-[11px] opacity-85 leading-snug break-words">
                        {w.hint}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void speakEnglishWord(w.word)}
                      className="p-1 rounded-full hover:bg-white/70 text-fc-hover"
                      title="Nghe phát âm"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                    {onQuickSaveWord ? (
                      <button
                        type="button"
                        onClick={() =>
                          onQuickSaveWord({
                            word: w.word,
                            meaning: w.hint ?? '',
                          })
                        }
                        className="p-1 rounded-full bg-white/80 hover:bg-fc-selected text-fc-hover border border-fc-selected-border"
                        title="Lưu vào Kho từ vựng SRS"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
