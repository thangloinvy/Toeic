import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, GripVertical, Image as ImageIcon, RotateCcw } from 'lucide-react';
import { VocabCardRecord } from '../../../types';
import {
  MatchPairMode,
  MatchTileItem,
  createMatchBoardTiles,
} from '../../../utils/vocabGames';
import { speakEnglishWord } from '../../../utils/vocabStudy';
import { VocabMediaPreview } from '../VocabMediaPreview';
import { GameSummaryCard } from './GameSummaryCard';

interface VocabMatchGameProps {
  poolCards: VocabCardRecord[];
  allCards: VocabCardRecord[];
  soundEnabled: boolean;
  fastestSeconds?: number | null;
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

export const VocabMatchGame: React.FC<VocabMatchGameProps> = ({
  poolCards,
  allCards,
  soundEnabled,
  fastestSeconds,
  bestScore,
  isPreviewMode = false,
  onCompleteSession,
  onReviewMissedInFlashcard,
  onBackToArcade,
}) => {
  const [pairTarget, setPairTarget] = useState<6 | 8>(6);
  const [matchMode, setMatchMode] = useState<MatchPairMode>('en_to_meaning');
  const [roundSeed, setRoundSeed] = useState(0);

  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [draggedTileId, setDraggedTileId] = useState<string | null>(null);
  const [dropHoverTileId, setDropHoverTileId] = useState<string | null>(null);

  const [matchedCardIds, setMatchedCardIds] = useState<Record<string, boolean>>({});
  const [successFlashPair, setSuccessFlashPair] = useState<string[]>([]);
  const [wrongShakePair, setWrongShakePair] = useState<string[]>([]);
  const [missedWords, setMissedWords] = useState<string[]>([]);
  const [wrongCount, setWrongCount] = useState(0);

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

  const actualPairs = Math.min(pairTarget, poolCards.length) as 6 | 8;

  const tiles: MatchTileItem[] = useMemo(() => {
    void roundSeed;
    return createMatchBoardTiles(poolCards, actualPairs);
  }, [poolCards, actualPairs, roundSeed]);

  const totalPairs = Math.floor(tiles.length / 2);

  const startNewRound = useCallback(
    (nextPairs?: 6 | 8, nextMode?: MatchPairMode) => {
      if (nextPairs) setPairTarget(nextPairs);
      if (nextMode) setMatchMode(nextMode);
      setSelectedTileId(null);
      setDraggedTileId(null);
      setDropHoverTileId(null);
      setMatchedCardIds({});
      setSuccessFlashPair([]);
      setWrongShakePair([]);
      setMissedWords([]);
      setWrongCount(0);
      setElapsedDeciSec(0);
      setPenaltyDeciSec(0);
      setPenaltyPopKey(0);
      setFinishedResult(null);
      submittedRef.current = false;
      startMsRef.current = performance.now();
      setRoundSeed((s) => s + 1);
    },
    []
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
      if (matchedCardIds[tileA.cardId] || matchedCardIds[tileB.cardId]) return;

      setSelectedTileId(null);

      // Đúng cặp: cùng cardId nhưng khác mặt (en <-> target)
      if (tileA.cardId === tileB.cardId && tileA.side !== tileB.side) {
        if (soundEnabled) {
          speakEnglishWord(tileA.card.word, 0.95);
        }
        setSuccessFlashPair([tileA.tileId, tileB.tileId]);
        const nextMatched = { ...matchedCardIds, [tileA.cardId]: true };

        window.setTimeout(() => {
          setSuccessFlashPair([]);
          setMatchedCardIds(nextMatched);

          const matchedCount = Object.keys(nextMatched).length;
          if (matchedCount >= totalPairs && totalPairs > 0 && !submittedRef.current) {
            submittedRef.current = true;
            const finalTenths =
              Math.floor((performance.now() - startMsRef.current) / 100) + penaltyDeciSec;
            const finalSec = Math.max(1, Math.round(finalTenths / 10));
            const attempts = totalPairs + wrongCount;
            const accuracy = attempts > 0 ? (totalPairs / attempts) * 100 : 100;
            const speedBonus = Math.max(0, 600 - finalTenths);
            const score = Math.max(80, totalPairs * 100 + speedBonus - wrongCount * 25);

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
              missedWords,
              isNewBest: beatFastest || beatScore,
            });

            onCompleteSession({
              score,
              durationSeconds: finalSec,
              accuracy,
              missedWords,
            });
          }
        }, 280);
      } else {
        // Ghép sai -> rung viền đỏ 400ms + cộng phạt +2.0s + ghi missed_words
        setWrongShakePair([tileA.tileId, tileB.tileId]);
        setWrongCount((w) => w + 1);
        setPenaltyDeciSec((p) => p + 20);
        setPenaltyPopKey((k) => k + 1);
        setMissedWords((prev) =>
          Array.from(new Set([...prev, tileA.card.word, tileB.card.word]))
        );

        window.setTimeout(() => {
          setWrongShakePair([]);
        }, 420);
      }
    },
    [
      tiles,
      matchedCardIds,
      soundEnabled,
      totalPairs,
      penaltyDeciSec,
      wrongCount,
      fastestSeconds,
      bestScore,
      missedWords,
      onCompleteSession,
    ]
  );

  const handleTileClick = (tileId: string) => {
    if (wrongShakePair.length > 0 || successFlashPair.length > 0) return;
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

  if (finishedResult) {
    return (
      <GameSummaryCard
        gameTitle="Ghép thẻ (Matching Pairs)"
        score={finishedResult.score}
        durationLabel={`${(finishedResult.durationTenths / 10).toFixed(1)}s`}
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

  return (
    <div className="space-y-4">
      <style>{`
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
      `}</style>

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
        {tiles.map((tile) => {
          const isMatched = Boolean(matchedCardIds[tile.cardId]);
          const isSelected = selectedTileId === tile.tileId;
          const isSuccess = successFlashPair.includes(tile.tileId);
          const isWrong = wrongShakePair.includes(tile.tileId);
          const isDropTarget =
            dropHoverTileId === tile.tileId && draggedTileId !== tile.tileId;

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

          let borderStyle =
            'bg-white border-2 border-slate-200 hover:border-indigo-300 text-slate-900';
          if (isSuccess) {
            borderStyle =
              'bg-emerald-100 border-2 border-emerald-500 text-emerald-950 scale-95';
          } else if (isWrong) {
            borderStyle = 'bg-rose-100 border-2 border-rose-500 text-rose-950';
          } else if (isSelected || isDropTarget) {
            borderStyle =
              'bg-indigo-50 border-2 border-indigo-600 text-indigo-950 shadow-sm ring-2 ring-indigo-200';
          }

          return (
            <div
              key={tile.tileId}
              role="button"
              tabIndex={0}
              draggable
              onClick={() => handleTileClick(tile.tileId)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleTileClick(tile.tileId);
                }
              }}
              onDragStart={(e) => {
                setDraggedTileId(tile.tileId);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', tile.tileId);
              }}
              onDragEnd={() => {
                setDraggedTileId(null);
                setDropHoverTileId(null);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (draggedTileId && draggedTileId !== tile.tileId) {
                  setDropHoverTileId(tile.tileId);
                }
              }}
              onDragLeave={() => {
                if (dropHoverTileId === tile.tileId) {
                  setDropHoverTileId(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                const sourceId = draggedTileId || e.dataTransfer.getData('text/plain');
                setDraggedTileId(null);
                setDropHoverTileId(null);
                if (sourceId && sourceId !== tile.tileId) {
                  evaluateTilePair(sourceId, tile.tileId);
                }
              }}
              style={
                isWrong ? { animation: 'matchTileShake 0.4s ease-in-out' } : undefined
              }
              className={`relative min-h-[96px] sm:min-h-[108px] p-3 rounded-2xl cursor-pointer select-none transition-all flex flex-col items-center justify-center text-center gap-1.5 ${borderStyle}`}
            >
              <span
                className={`absolute top-2 left-2 px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider ${
                  tile.side === 'en'
                    ? 'bg-indigo-100 text-indigo-700'
                    : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                {tile.side === 'en' ? 'EN' : 'TOEIC'}
              </span>

              <GripVertical className="w-3 h-3 text-slate-300 absolute top-2 right-2" />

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
            </div>
          );
        })}
      </div>
    </div>
  );
};
