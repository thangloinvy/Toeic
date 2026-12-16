import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Image as ImageIcon, RotateCcw } from 'lucide-react';
import { VocabCardRecord } from '../../../types';
import {
  MatchPairMode,
  MatchTileItem,
  createMatchBoardTiles,
} from '../../../utils/vocabGames';
import { speakEnglishWord } from '../../../utils/vocabStudy';
import { VocabMediaPreview } from '../VocabMediaPreview';
import { GameSummaryCard } from './GameSummaryCard';
import {
  InteractiveMatchTile,
  PointerDragFloatingGhost,
  UNIFIED_MATCH_STYLES_CSS,
  usePointerMatchDrag,
} from '../../shared/UnifiedMatchingBoard';

interface VocabMatchGameProps {
  poolCards: VocabCardRecord[];
  allCards: VocabCardRecord[];
  soundEnabled: boolean;
  fastestSeconds?: number | null;
  bestScore?: number | null;
  onCompleteSession: (result: {
    score: number;
    durationSeconds: number;
    accuracy: number;
    missedWords: string[];
  }) => void;
  onReviewMissedInFlashcard?: (words: string[]) => void;
  onBackToArcade: () => void;
}

export const VocabMatchGame: React.FC<VocabMatchGameProps> = ({
  poolCards,
  allCards,
  soundEnabled,
  fastestSeconds,
  bestScore,
  onCompleteSession,
  onReviewMissedInFlashcard,
  onBackToArcade,
}) => {
  const [pairTarget, setPairTarget] = useState<6 | 8>(6);
  const [matchMode, setMatchMode] = useState<MatchPairMode>('en_to_meaning');
  const [roundSeed, setRoundSeed] = useState(0);

  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [draggingTileId, setDraggingTileId] = useState<string | null>(null);

  const [matchedCardIds, setMatchedCardIds] = useState<Record<string, boolean>>({});
  const [successFlashPair, setSuccessFlashPair] = useState<string[]>([]);
  const [wrongShakePair, setWrongShakePair] = useState<string[]>([]);

  // Đồng hồ chính xác 0.1 giây + phạt +2.0s khi ghép sai
  const [elapsedDeciSec, setElapsedDeciSec] = useState(0);
  const [penaltyDeciSec, setPenaltyDeciSec] = useState(0);
  const [penaltyPopKey, setPenaltyPopKey] = useState(0);

  const [finishedResult, setFinishedResult] = useState<{
    score: number;
    durationTenths: number;
    accuracy: number;
    missedWords: string[];
    isNewBest: boolean;
  } | null>(null);

  const startMsRef = useRef<number>(performance.now());
  const submittedRef = useRef(false);
  const matchedCardIdsRef = useRef<Record<string, boolean>>({});
  const wrongCountRef = useRef(0);
  const penaltyDeciRef = useRef(0);
  const missedWordsRef = useRef<string[]>([]);
  const pendingTimersRef = useRef<number[]>([]);

  const clearAllTimers = useCallback(() => {
    for (const id of pendingTimersRef.current) {
      window.clearTimeout(id);
    }
    pendingTimersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      pendingTimersRef.current = pendingTimersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    pendingTimersRef.current.push(id);
  }, []);

  useEffect(() => {
    return () => {
      clearAllTimers();
    };
  }, [clearAllTimers]);

  const actualPairs = Math.min(pairTarget, poolCards.length) as 6 | 8;

  const tiles: MatchTileItem[] = useMemo(() => {
    void roundSeed;
    return createMatchBoardTiles(poolCards, actualPairs);
  }, [poolCards, actualPairs, roundSeed]);

  const totalPairs = Math.floor(tiles.length / 2);

  const startNewRound = useCallback(
    (nextPairs?: 6 | 8, nextMode?: MatchPairMode) => {
      clearAllTimers();
      if (nextPairs) setPairTarget(nextPairs);
      if (nextMode) setMatchMode(nextMode);
      setSelectedTileId(null);
      setDraggingTileId(null);
      setMatchedCardIds({});
      matchedCardIdsRef.current = {};
      setSuccessFlashPair([]);
      setWrongShakePair([]);
      missedWordsRef.current = [];
      wrongCountRef.current = 0;
      setElapsedDeciSec(0);
      setPenaltyDeciSec(0);
      penaltyDeciRef.current = 0;
      setPenaltyPopKey(0);
      setFinishedResult(null);
      submittedRef.current = false;
      startMsRef.current = performance.now();
      setRoundSeed((s) => s + 1);
    },
    [clearAllTimers]
  );

  useEffect(() => {
    startMsRef.current = performance.now();
  }, [roundSeed]);

  useEffect(() => {
    if (finishedResult) return;
    const id = window.setInterval(() => {
      const diffDeci = Math.floor((performance.now() - startMsRef.current) / 100);
      setElapsedDeciSec(diffDeci);
    }, 100);
    return () => window.clearInterval(id);
  }, [finishedResult, roundSeed]);

  const totalDeciSec = elapsedDeciSec + penaltyDeciSec;
  const formattedTimer = `${(totalDeciSec / 10).toFixed(1)}s`;

  const evaluateTilePair = useCallback(
    (tileAId: string, tileBId: string) => {
      if (tileAId === tileBId) {
        setSelectedTileId(null);
        return;
      }
      const tileA = tiles.find((t) => t.tileId === tileAId);
      const tileB = tiles.find((t) => t.tileId === tileBId);
      if (!tileA || !tileB) return;
      if (matchedCardIdsRef.current[tileA.cardId] || matchedCardIdsRef.current[tileB.cardId]) {
        return;
      }

      setSelectedTileId(null);

      // Đúng cặp: cùng cardId nhưng khác mặt (en <-> target)
      if (tileA.cardId === tileB.cardId && tileA.side !== tileB.side) {
        if (soundEnabled) {
          speakEnglishWord(tileA.card.word, 0.95);
        }
        const pairIds = [tileA.tileId, tileB.tileId];
        setSuccessFlashPair((prev) => [...prev, ...pairIds]);
        matchedCardIdsRef.current = {
          ...matchedCardIdsRef.current,
          [tileA.cardId]: true,
        };
        const snapshotMatched = { ...matchedCardIdsRef.current };

        scheduleTimer(() => {
          setSuccessFlashPair((prev) => prev.filter((id) => !pairIds.includes(id)));
          setMatchedCardIds(snapshotMatched);

          const matchedCount = Object.keys(snapshotMatched).length;
          if (matchedCount >= totalPairs && totalPairs > 0 && !submittedRef.current) {
            submittedRef.current = true;
            const finalTenths =
              Math.floor((performance.now() - startMsRef.current) / 100) +
              penaltyDeciRef.current;
            const finalSec = Math.max(1, Math.round(finalTenths / 10));
            const curWrong = wrongCountRef.current;
            const curMissed = missedWordsRef.current;
            const attempts = totalPairs + curWrong;
            const accuracy = attempts > 0 ? (totalPairs / attempts) * 100 : 100;
            const speedBonus = Math.max(0, 600 - finalTenths);
            const score = Math.max(80, totalPairs * 100 + speedBonus - curWrong * 25);

            const beatFastest =
              fastestSeconds !== undefined && fastestSeconds !== null && fastestSeconds > 0
                ? finalSec < fastestSeconds
                : false;
            const beatScore =
              bestScore !== undefined && bestScore !== null ? score > bestScore : true;

            setFinishedResult({
              score,
              durationTenths: finalTenths,
              accuracy,
              missedWords: curMissed,
              isNewBest: beatFastest || beatScore,
            });

            onCompleteSession({
              score,
              durationSeconds: finalSec,
              accuracy,
              missedWords: curMissed,
            });
          }
        }, 260);
      } else {
        // Ghép sai -> rung viền đỏ 400ms + cộng phạt +2.0s + ghi missed_words
        const pairIds = [tileA.tileId, tileB.tileId];
        setWrongShakePair(pairIds);
        wrongCountRef.current += 1;
        penaltyDeciRef.current += 20;
        setPenaltyDeciSec(penaltyDeciRef.current);
        setPenaltyPopKey((k) => k + 1);
        missedWordsRef.current = Array.from(
          new Set([...missedWordsRef.current, tileA.card.word, tileB.card.word])
        );

        scheduleTimer(() => {
          setWrongShakePair((prev) => prev.filter((id) => !pairIds.includes(id)));
        }, 420);
      }
    },
    [tiles, soundEnabled, totalPairs, fastestSeconds, bestScore, onCompleteSession, scheduleTimer]
  );

  const handleTileClick = (tileId: string) => {
    if (wrongShakePair.includes(tileId) || successFlashPair.includes(tileId)) return;
    if (!selectedTileId) {
      setSelectedTileId(tileId);
      return;
    }
    if (selectedTileId === tileId) {
      setSelectedTileId(null);
      return;
    }
    evaluateTilePair(selectedTileId, tileId);
  };

  const pointerDrag = usePointerMatchDrag({
    enabled: !finishedResult,
    onDragStartTile: (id) => setDraggingTileId(id),
    onDropTile: (sourceId, targetId) => {
      setDraggingTileId(null);
      if (sourceId && targetId && sourceId !== targetId) {
        evaluateTilePair(sourceId, targetId);
      }
    },
    onDragCancel: () => setDraggingTileId(null),
  });

  if (finishedResult) {
    return (
      <GameSummaryCard
        gameTitle="Ghép thẻ (Matching Pairs)"
        score={finishedResult.score}
        durationLabel={`${(finishedResult.durationTenths / 10).toFixed(1)}s`}
        accuracy={finishedResult.accuracy}
        isNewPersonalBest={finishedResult.isNewBest}
        missedWords={finishedResult.missedWords}
        allCards={allCards}
        onPlayAgain={() => startNewRound()}
        onReviewMissedInFlashcard={onReviewMissedInFlashcard}
        onBackToArcade={onBackToArcade}
      />
    );
  }

  return (
    <div className="space-y-4">
      <style>{UNIFIED_MATCH_STYLES_CSS}</style>
      <PointerDragFloatingGhost preview={pointerDrag.dragPreview} />

      {/* Top Controls & Stopwatch */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 p-0.5 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => startNewRound(6)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                pairTarget === 6
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              6 cặp (12 thẻ)
            </button>
            <button
              type="button"
              disabled={poolCards.length < 7}
              onClick={() => startNewRound(8)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all disabled:opacity-40 ${
                pairTarget === 8
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              8 cặp (16 thẻ)
            </button>
          </div>

          <div className="inline-flex bg-slate-100 p-0.5 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => startNewRound(undefined, 'en_to_meaning')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                matchMode === 'en_to_meaning'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Từ Anh ↔ Nghĩa TOEIC
            </button>
            <button
              type="button"
              onClick={() => startNewRound(undefined, 'en_to_media_meaning')}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                matchMode === 'en_to_media_meaning'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Từ Anh ↔ Ảnh/GIF + Nghĩa</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {fastestSeconds ? (
            <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
              Kỷ lục: {fastestSeconds}s
            </span>
          ) : null}

          <div className="relative inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-sm font-mono font-extrabold tabular-nums">
            <Clock className="w-4 h-4 text-emerald-400" />
            <span>{formattedTimer}</span>
            {penaltyPopKey > 0 ? (
              <span
                key={penaltyPopKey}
                style={{ animation: 'penaltyFloatUp 0.85s ease-out forwards' }}
                className="absolute -top-3 -right-2 px-1.5 py-0.5 rounded bg-rose-600 text-[11px] font-extrabold text-white shadow-md pointer-events-none"
              >
                +2.0s
              </span>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => startNewRound()}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            title="Xáo bài mới"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="text-xs text-slate-500 flex items-center justify-between px-1">
        <span>
          Mẹo: Kéo thả thẻ này chồng lên thẻ tương ứng HOẶC nhấp chọn lần lượt 2 thẻ (Ghép sai phạt +2.0s)
        </span>
        <span className="font-semibold text-indigo-700 tabular-nums">
          Đã ghép: {Object.keys(matchedCardIds).length}/{totalPairs} cặp
        </span>
      </div>

      {/* Compact Board Fitting Laptop Screen Without Scrolling */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        {(() => {
          const draggedTile = draggingTileId
            ? tiles.find((t) => t.tileId === draggingTileId) ?? null
            : null;
          return tiles.map((tile) => {
            const isMatched = Boolean(matchedCardIds[tile.cardId]);
            const isSelected = selectedTileId === tile.tileId;
            const isSuccess = successFlashPair.includes(tile.tileId);
            const isWrong = wrongShakePair.includes(tile.tileId);
            const isBeingDragged = draggingTileId === tile.tileId;
            const isDropTarget = Boolean(
              draggedTile &&
                draggedTile.side !== tile.side &&
                pointerDrag.hoveredTileId === tile.tileId
            );

          if (isMatched) {
            return (
              <div
                key={tile.tileId}
                aria-hidden="true"
                className="min-h-[96px] sm:min-h-[108px] rounded-2xl border border-dashed border-slate-200 bg-slate-100/40 opacity-30 scale-95 transition-all duration-300 pointer-events-none flex items-center justify-center text-[11px] font-semibold text-slate-400"
              >
                ✓ Đã ghép
              </div>
            );
          }

          return (
            <InteractiveMatchTile
              key={tile.tileId}
              tileId={tile.tileId}
              dragLabel={tile.side === 'en' ? tile.card.word : tile.card.toeic_meaning}
              draggable
              isSelected={isSelected}
              isDropTarget={isDropTarget}
              isBeingDragged={isBeingDragged}
              isSuccess={isSuccess}
              isWrong={isWrong}
              badgeText={tile.side === 'en' ? 'EN' : 'TOEIC'}
              badgeClassName={
                tile.side === 'en'
                  ? 'bg-indigo-100 text-indigo-700'
                  : 'bg-emerald-100 text-emerald-700'
              }
              onPointerStartDrag={pointerDrag.beginTilePointerDown}
              shouldSuppressClick={pointerDrag.shouldSuppressClick}
              onSelect={() => handleTileClick(tile.tileId)}
              className="min-h-[96px] sm:min-h-[108px] p-3 flex flex-col items-center justify-center text-center gap-1.5"
            >
              {tile.side === 'en' ? (
                <div className="pt-2">
                  <div className="text-base sm:text-lg font-extrabold tracking-tight leading-snug">
                    {tile.card.word}
                  </div>
                  {tile.card.part_of_speech ? (
                    <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                      ({tile.card.part_of_speech})
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="pt-3 space-y-1.5 w-full flex flex-col items-center">
                  {matchMode === 'en_to_media_meaning' && tile.card.media_url ? (
                    <VocabMediaPreview
                      cardId={tile.card.id}
                      variant="thumbnail"
                      lazyPlay
                      mediaUrl={tile.card.media_url}
                      mediaType={tile.card.media_type}
                      alt={tile.card.toeic_meaning}
                      className="h-12 w-20 rounded-lg border border-slate-200 object-cover bg-slate-50"
                    />
                  ) : null}
                  <div className="text-xs sm:text-sm font-bold leading-snug line-clamp-3">
                    {tile.card.toeic_meaning}
                  </div>
                </div>
              )}
            </InteractiveMatchTile>
          );
          });
        })()}
      </div>
    </div>
  );
};
