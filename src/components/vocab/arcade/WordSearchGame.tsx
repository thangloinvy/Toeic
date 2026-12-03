import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  HelpCircle,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { VocabCardRecord } from '../../../types';
import {
  GridCellCoord,
  WordSearchDifficulty,
  computeSnappedLineCells,
  doCellPathsMatch,
  generateWordSearchPuzzle,
} from '../../../utils/vocabGames';
import { buildLetterMaskHint, speakEnglishWord } from '../../../utils/vocabStudy';
import { VocabMediaPreview } from '../VocabMediaPreview';
import { GameSummaryCard } from './GameSummaryCard';

interface WordSearchGameProps {
  poolCards: VocabCardRecord[];
  allCards: VocabCardRecord[];
  soundEnabled: boolean;
  bestScore?: number | null;
  isPreviewMode?: boolean;
  onCompleteSession: (result: {
    score: number;
    durationSeconds: number;
    accuracy: number;
    missedWords: string[];
  }) => void;
  onReviewMissedInFlashcard?: (words: string[]) => void;
  onBackToArcade: () => void;
}

const PASTEL_STYLES = [
  'bg-emerald-200/90 text-emerald-950 border-emerald-400',
  'bg-sky-200/90 text-sky-950 border-sky-400',
  'bg-amber-200/90 text-amber-950 border-amber-400',
  'bg-violet-200/90 text-violet-950 border-violet-400',
  'bg-rose-200/90 text-rose-950 border-rose-400',
  'bg-teal-200/90 text-teal-950 border-teal-400',
  'bg-indigo-200/90 text-indigo-950 border-indigo-400',
  'bg-orange-200/90 text-orange-950 border-orange-400',
];

function formatTimeSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const WordSearchGame: React.FC<WordSearchGameProps> = ({
  poolCards,
  allCards,
  soundEnabled,
  bestScore,
  isPreviewMode = false,
  onCompleteSession,
  onReviewMissedInFlashcard,
  onBackToArcade,
}) => {
  const [difficulty, setDifficulty] = useState<WordSearchDifficulty>('easy');
  const [roundSeed, setRoundSeed] = useState(0);
  const [showEasyEnglish, setShowEasyEnglish] = useState(false);
  const [letterHintIds, setLetterHintIds] = useState<Record<string, boolean>>({});
  const [foundIds, setFoundIds] = useState<Record<string, boolean>>({});
  const [revealedMissedIds, setRevealedMissedIds] = useState<Record<string, boolean>>({});
  const [wrongAttempts, setWrongAttempts] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [finishedResult, setFinishedResult] = useState<{
    score: number;
    durationSeconds: number;
    accuracy: number;
    missedWords: string[];
    isNewBest: boolean;
  } | null>(null);

  // Selection states (supports both Pointer Drag & 2-Click Selection)
  const [dragStart, setDragStart] = useState<GridCellCoord | null>(null);
  const [isPointerDown, setIsPointerDown] = useState(false);
  const [hasDraggedAway, setHasDraggedAway] = useState(false);
  const [clickAnchor, setClickAnchor] = useState<GridCellCoord | null>(null);
  const [hoverCell, setHoverCell] = useState<GridCellCoord | null>(null);
  const [wrongFlashCells, setWrongFlashCells] = useState<string[]>([]);

  const submittedRef = useRef(false);

  const puzzle = useMemo(() => {
    void roundSeed;
    return generateWordSearchPuzzle(poolCards, difficulty, 8);
  }, [poolCards, difficulty, roundSeed]);

  const startNewRound = useCallback((nextDiff?: WordSearchDifficulty) => {
    if (nextDiff) setDifficulty(nextDiff);
    setFoundIds({});
    setRevealedMissedIds({});
    setLetterHintIds({});
    setWrongAttempts(0);
    setElapsedSec(0);
    setDragStart(null);
    setIsPointerDown(false);
    setHasDraggedAway(false);
    setClickAnchor(null);
    setHoverCell(null);
    setWrongFlashCells([]);
    setFinishedResult(null);
    submittedRef.current = false;
    setRoundSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    if (finishedResult) return;
    const id = window.setInterval(() => {
      setElapsedSec((t) => t + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [finishedResult, roundSeed]);

  const activeStart = isPointerDown ? dragStart : clickAnchor;
  const previewPath = useMemo(() => {
    if (!activeStart) return [];
    const target = hoverCell ?? activeStart;
    return computeSnappedLineCells(activeStart, target, puzzle.size);
  }, [activeStart, hoverCell, puzzle.size]);

  const previewSet = useMemo(
    () => new Set(previewPath.map((c) => `${c.r}-${c.c}`)),
    [previewPath]
  );

  // Map cell -> colorIndex of found words
  const foundCellColorMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const pw of puzzle.placedWords) {
      if (!foundIds[pw.card.id]) continue;
      for (const cell of pw.cells) {
        map.set(`${cell.r}-${cell.c}`, pw.colorIndex);
      }
    }
    return map;
  }, [puzzle.placedWords, foundIds]);

  const finalizeIfComplete = useCallback(
    (
      nextFound: Record<string, boolean>,
      nextRevealedMissed: Record<string, boolean>,
      nextWrong: number
    ) => {
      if (submittedRef.current) return;
      const totalWords = puzzle.placedWords.length;
      if (totalWords === 0) return;
      const foundCount = puzzle.placedWords.filter((w) => nextFound[w.card.id]).length;
      if (foundCount < totalWords) return;

      submittedRef.current = true;
      const missedList = puzzle.placedWords
        .filter((w) => nextRevealedMissed[w.card.id] || letterHintIds[w.card.id])
        .map((w) => w.card.word);

      const cleanFoundCount = totalWords - Object.keys(nextRevealedMissed).length;
      const totalAttempts = totalWords + nextWrong;
      const accuracy =
        totalAttempts > 0
          ? Math.max(0, Math.min(100, (cleanFoundCount / totalAttempts) * 100))
          : 100;
      const timeBonus = Math.max(0, 180 - elapsedSec) * 2;
      const hintPenalty = Object.keys(letterHintIds).length * 20 + Object.keys(nextRevealedMissed).length * 60;
      const score = Math.max(
        50,
        cleanFoundCount * 120 + timeBonus - nextWrong * 15 - hintPenalty
      );
      const isNewBest = bestScore !== undefined && bestScore !== null ? score > bestScore : score > 0;

      setFinishedResult({
        score,
        durationSeconds: Math.max(1, elapsedSec),
        accuracy,
        missedWords: missedList,
        isNewBest,
      });

      onCompleteSession({
        score,
        durationSeconds: Math.max(1, elapsedSec),
        accuracy,
        missedWords: missedList,
      });
    },
    [puzzle.placedWords, letterHintIds, elapsedSec, bestScore, onCompleteSession]
  );

  const evaluateSelectedPath = useCallback(
    (path: GridCellCoord[]) => {
      if (path.length < 2) return;
      const matched = puzzle.placedWords.find(
        (pw) => !foundIds[pw.card.id] && doCellPathsMatch(path, pw.cells)
      );

      if (matched) {
        const nextFound = { ...foundIds, [matched.card.id]: true };
        setFoundIds(nextFound);
        if (soundEnabled) {
          speakEnglishWord(matched.card.word, 0.95);
        }
        finalizeIfComplete(nextFound, revealedMissedIds, wrongAttempts);
      } else {
        const nextWrong = wrongAttempts + 1;
        setWrongAttempts(nextWrong);
        const keys = path.map((c) => `${c.r}-${c.c}`);
        setWrongFlashCells(keys);
        window.setTimeout(() => {
          setWrongFlashCells([]);
        }, 360);
      }
    },
    [puzzle.placedWords, foundIds, soundEnabled, finalizeIfComplete, revealedMissedIds, wrongAttempts]
  );

  const handleCellPointerDown = (r: number, c: number, e: React.PointerEvent) => {
    e.preventDefault();
    setIsPointerDown(true);
    setDragStart({ r, c });
    setHoverCell({ r, c });
    setHasDraggedAway(false);
  };

  const handleGridPointerMove = (e: React.PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const cellEl = el?.closest('[data-ws-cell="true"]') as HTMLElement | null;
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
    if (!isPointerDown || !dragStart) return;
    setIsPointerDown(false);

    if (hasDraggedAway && hoverCell) {
      const path = computeSnappedLineCells(dragStart, hoverCell, puzzle.size);
      evaluateSelectedPath(path);
      setClickAnchor(null);
      setDragStart(null);
      return;
    }

    // Chế độ 2-Click trên trackpad: Nhấp ô đầu -> Nhấp ô cuối
    if (!clickAnchor) {
      setClickAnchor(dragStart);
    } else if (clickAnchor.r === dragStart.r && clickAnchor.c === dragStart.c) {
      setClickAnchor(null);
    } else {
      const path = computeSnappedLineCells(clickAnchor, dragStart, puzzle.size);
      if (path.length >= 2 && path[path.length - 1].r === dragStart.r && path[path.length - 1].c === dragStart.c) {
        evaluateSelectedPath(path);
        setClickAnchor(null);
      } else {
        // Nếu ô thứ 2 không thẳng hàng -> đặt lại làm ô đầu mới
        setClickAnchor(dragStart);
      }
    }
    setDragStart(null);
  };

  const handleRevealWordOnGrid = (cardId: string, word: string) => {
    const nextFound = { ...foundIds, [cardId]: true };
    const nextRevealed = { ...revealedMissedIds, [cardId]: true };
    setFoundIds(nextFound);
    setRevealedMissedIds(nextRevealed);
    if (soundEnabled) {
      speakEnglishWord(word, 0.92);
    }
    finalizeIfComplete(nextFound, nextRevealed, wrongAttempts);
  };

  if (finishedResult) {
    return (
      <GameSummaryCard
        gameTitle="Word Search (Truy tìm từ ẩn)"
        score={finishedResult.score}
        durationLabel={formatTimeSec(finishedResult.durationSeconds)}
        accuracy={finishedResult.accuracy}
        isNewPersonalBest={finishedResult.isNewBest}
        isPreviewMode={isPreviewMode}
        missedWords={finishedResult.missedWords}
        allCards={allCards}
        onPlayAgain={() => startNewRound()}
        onReviewMissedInFlashcard={onReviewMissedInFlashcard}
        onBackToArcade={onBackToArcade}
      />
    );
  }

  const foundCount = puzzle.placedWords.filter((w) => foundIds[w.card.id]).length;

  return (
    <div className="space-y-4">
      {/* Game Control Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 p-0.5 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => startNewRound('easy')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                difficulty === 'easy'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dễ (Ngang &amp; Dọc)
            </button>
            <button
              type="button"
              onClick={() => startNewRound('hard')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                difficulty === 'hard'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Khó (Chéo &amp; Ngược)
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              const allIds: Record<string, boolean> = {};
              puzzle.placedWords.forEach((pw) => {
                allIds[pw.card.id] = true;
              });
              setLetterHintIds(allIds);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl hover:bg-amber-100"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Gợi ý chữ cái đầu</span>
          </button>

          <button
            type="button"
            onClick={() => setShowEasyEnglish((v) => !v)}
            className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors ${
              showEasyEnglish
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>
              {showEasyEnglish
                ? 'Đang bật chế độ dễ (hiện từ Anh)'
                : 'Bật chế độ dễ (hiện từ tiếng Anh)'}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2.5 text-xs">
          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 font-bold text-emerald-800 tabular-nums">
            Đã tìm: {foundCount}/{puzzle.placedWords.length}
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-bold text-slate-700 tabular-nums">
            <Clock className="w-3.5 h-3.5 text-indigo-600" />
            {formatTimeSec(elapsedSec)}
          </span>
          <button
            type="button"
            onClick={() => startNewRound()}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            title="Đổi bảng chữ mới"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Letter Grid */}
        <div
          className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs"
          onPointerMove={handleGridPointerMove}
          onPointerUp={handleGridPointerUp}
          onPointerLeave={() => {
            if (isPointerDown) handleGridPointerUp();
          }}
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500 mb-3">
            <span>
              Lưới <b>{puzzle.size}×{puzzle.size}</b> • Kéo chuột giữ HOẶC nhấp ô đầu → nhấp ô cuối
            </span>
            {clickAnchor ? (
              <span className="font-semibold text-indigo-600">
                Đã chọn ô đầu — nhấp ô cuối để nối từ
              </span>
            ) : null}
          </div>

          <div
            className="grid gap-1 sm:gap-1.5 mx-auto select-none touch-none max-w-[480px]"
            style={{
              gridTemplateColumns: `repeat(${puzzle.size}, minmax(0, 1fr))`,
            }}
          >
            {puzzle.grid.map((row, r) =>
              row.map((letter, c) => {
                const key = `${r}-${c}`;
                const isWrong = wrongFlashCells.includes(key);
                const isPreview = previewSet.has(key);
                const isAnchor = clickAnchor?.r === r && clickAnchor?.c === c;
                const foundColorIdx = foundCellColorMap.get(key);

                let cellClass =
                  'bg-slate-50 text-slate-800 border-slate-200 hover:bg-indigo-50 hover:border-indigo-300';

                if (isWrong) {
                  cellClass = 'bg-rose-200 text-rose-950 border-rose-400 scale-95';
                } else if (isPreview) {
                  cellClass =
                    'bg-indigo-600 text-white border-indigo-700 shadow-xs scale-[1.03]';
                } else if (foundColorIdx !== undefined) {
                  cellClass = PASTEL_STYLES[foundColorIdx];
                }

                return (
                  <div
                    key={key}
                    data-ws-cell="true"
                    data-r={r}
                    data-c={c}
                    onPointerDown={(e) => handleCellPointerDown(r, c, e)}
                    className={`aspect-square flex items-center justify-center rounded-lg border font-mono font-extrabold cursor-pointer transition-all ${
                      puzzle.size >= 12 ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'
                    } ${cellClass} ${isAnchor ? 'ring-2 ring-indigo-500 ring-offset-1' : ''}`}
                  >
                    {letter}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Anti-Mindless Meaning Clue List */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                <span>Danh sách Nghĩa gợi ý</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Nhớ từ tiếng Anh từ nghĩa TOEIC rồi tìm trên bảng chữ cái
              </p>
            </div>
          </div>

          <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
            {puzzle.placedWords.map((pw) => {
              const isFound = Boolean(foundIds[pw.card.id]);
              const showHint = Boolean(letterHintIds[pw.card.id]);
              const letterMask = buildLetterMaskHint(pw.card.word);

              return (
                <div
                  key={pw.card.id}
                  className={`p-3 rounded-xl border transition-all ${
                    isFound
                      ? 'bg-emerald-50/60 border-emerald-200'
                      : 'bg-slate-50/70 border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-xs sm:text-sm font-bold ${
                            isFound
                              ? 'line-through text-slate-500'
                              : 'text-slate-900'
                          }`}
                        >
                          {pw.card.toeic_meaning}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-indigo-700 shrink-0">
                          {pw.gridWord.length} chữ
                          {pw.removedSpacesOrSymbols ? ' • viết liền' : ''}
                        </span>
                        {pw.card.part_of_speech ? (
                          <span className="text-[10px] font-medium text-slate-500">
                            ({pw.card.part_of_speech})
                          </span>
                        ) : null}
                      </div>

                      {!isFound && showEasyEnglish ? (
                        <div className="text-xs font-extrabold text-indigo-700 font-mono">
                          Từ cần tìm: {pw.card.word.toUpperCase()}
                        </div>
                      ) : null}

                      {!isFound && showHint && !showEasyEnglish ? (
                        <div className="text-xs font-mono font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-0.5 inline-block whitespace-pre">
                          {letterMask}
                        </div>
                      ) : null}

                      {isFound ? (
                        <div className="pt-1 space-y-1">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span className="text-sm font-extrabold text-emerald-900">
                              {pw.card.word}
                            </span>
                            <button
                              type="button"
                              onClick={() => speakEnglishWord(pw.card.word, 0.95)}
                              className="p-1 rounded-full text-indigo-600 hover:bg-indigo-100"
                              title="Nghe phát âm"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {pw.card.example_sentence ? (
                            <p className="text-[11px] text-slate-600 italic leading-relaxed">
                              &ldquo;{pw.card.example_sentence}&rdquo;
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 pt-1">
                          {!showHint && !showEasyEnglish ? (
                            <button
                              type="button"
                              onClick={() =>
                                setLetterHintIds((m) => ({ ...m, [pw.card.id]: true }))
                              }
                              className="text-[11px] font-semibold text-amber-700 hover:underline"
                            >
                              Gợi ý chữ đầu
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => handleRevealWordOnGrid(pw.card.id, pw.card.word)}
                            className="text-[11px] font-medium text-slate-400 hover:text-rose-600 hover:underline"
                          >
                            Hiện đáp án trên lưới
                          </button>
                        </div>
                      )}
                    </div>

                    {pw.card.media_url ? (
                      <div className="shrink-0">
                        <VocabMediaPreview
                          cardId={pw.card.id}
                          variant="thumbnail"
                          lazyPlay
                          mediaUrl={pw.card.media_url}
                          mediaType={pw.card.media_type}
                          alt={pw.card.toeic_meaning}
                          className="h-12 w-16 rounded-lg border border-slate-200 object-cover bg-white"
                        />
                      </div>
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
