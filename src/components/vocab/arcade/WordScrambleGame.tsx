import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Delete,
  Flame,
  HelpCircle,
  Lightbulb,
  RotateCcw,
  Shuffle,
  SkipForward,
  Sparkles,
  Volume2,
  XCircle,
} from 'lucide-react';
import { VocabCardRecord } from '../../../types';
import {
  ScrambleLetterTile,
  ScrambleSlot,
  WordScrambleDifficulty,
  WordScrambleItem,
  WordScramblePromptMode,
  computeWordScrambleScore,
  createWordScrambleDeck,
  describeWordCharCountHint,
  maskWordInExampleSentence,
  shuffleArray,
} from '../../../utils/vocabGames';
import { speakEnglishWord } from '../../../utils/vocabStudy';
import { VocabMediaPreview } from '../VocabMediaPreview';
import { GameSummaryCard } from './GameSummaryCard';

interface WordScrambleGameProps {
  poolCards: VocabCardRecord[];
  allCards: VocabCardRecord[];
  soundEnabled: boolean;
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

const HARD_WORD_TIME_LIMIT_SEC = 25;

function formatTimeSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function buildInitialPlacement(item: WordScrambleItem): {
  placed: Array<string | null>;
  locked: boolean[];
} {
  const len = item.targetLetters.length;
  const placed: Array<string | null> = Array.from({ length: len }, () => null);
  const locked: boolean[] = Array.from({ length: len }, () => false);
  const usedTileIds = new Set<string>();

  for (let i = 0; i < Math.min(item.prefilledCount, len); i++) {
    const ch = item.targetLetters[i];
    const match = item.tiles.find((t) => t.char === ch && !usedTileIds.has(t.id));
    if (match) {
      placed[i] = match.id;
      locked[i] = true;
      usedTileIds.add(match.id);
    }
  }
  return { placed, locked };
}

function groupSlotsIntoWords(slots: ScrambleSlot[]): Array<{
  separatorBefore?: string;
  items: ScrambleSlot[];
}> {
  const groups: Array<{ separatorBefore?: string; items: ScrambleSlot[] }> = [];
  let current: { separatorBefore?: string; items: ScrambleSlot[] } = { items: [] };

  for (const slot of slots) {
    if (slot.kind === 'separator') {
      if (current.items.length > 0) {
        groups.push(current);
      }
      current = { separatorBefore: slot.char, items: [] };
    } else {
      current.items.push(slot);
    }
  }
  if (current.items.length > 0) {
    groups.push(current);
  }
  return groups;
}

export const WordScrambleGame: React.FC<WordScrambleGameProps> = ({
  poolCards,
  allCards,
  soundEnabled,
  bestScore,
  onCompleteSession,
  onReviewMissedInFlashcard,
  onBackToArcade,
}) => {
  const [difficulty, setDifficulty] = useState<WordScrambleDifficulty>('medium');
  const [promptMode, setPromptMode] = useState<WordScramblePromptMode>('meaning_to_word');
  const [roundSeed, setRoundSeed] = useState(0);

  const deck = useMemo(() => {
    void roundSeed;
    return createWordScrambleDeck(poolCards, difficulty);
  }, [poolCards, difficulty, roundSeed]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [bankOrder, setBankOrder] = useState<ScrambleLetterTile[]>([]);
  const [placedTileIds, setPlacedTileIds] = useState<Array<string | null>>([]);
  const [lockedSlots, setLockedSlots] = useState<boolean[]>([]);

  const [wordStatus, setWordStatus] = useState<'playing' | 'correct' | 'wrong' | 'revealed'>('playing');
  const [wordWrongAttempts, setWordWrongAttempts] = useState(0);
  const [wordHintsUsed, setWordHintsUsed] = useState(0);
  const [showMeaningCue, setShowMeaningCue] = useState(false);
  const [wrongKeyFlash, setWrongKeyFlash] = useState(false);

  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [solvedCleanCount, setSolvedCleanCount] = useState(0);
  const [totalWrongAttempts, setTotalWrongAttempts] = useState(0);
  const [missedWords, setMissedWords] = useState<string[]>([]);

  const [elapsedSec, setElapsedSec] = useState(0);
  const [wordTimeLeft, setWordTimeLeft] = useState(HARD_WORD_TIME_LIMIT_SEC);

  const [finishedResult, setFinishedResult] = useState<{
    score: number;
    durationSeconds: number;
    accuracy: number;
    missedWords: string[];
    isNewBest: boolean;
  } | null>(null);

  const submittedRef = useRef(false);
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const wrongFlashTimerRef = useRef<number | null>(null);

  const currentItem = deck[currentIndex] ?? null;
  const maxHintsPerWord = difficulty === 'easy' ? 99 : 2;

  const tileById = useMemo(() => {
    const map = new Map<string, ScrambleLetterTile>();
    for (const t of currentItem?.tiles ?? []) {
      map.set(t.id, t);
    }
    return map;
  }, [currentItem]);

  const usedTileIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const id of placedTileIds) {
      if (id) set.add(id);
    }
    return set;
  }, [placedTileIds]);

  const wordGroups = useMemo(
    () => (currentItem ? groupSlotsIntoWords(currentItem.slots) : []),
    [currentItem]
  );

  const clearTimers = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    if (wrongFlashTimerRef.current !== null) {
      window.clearTimeout(wrongFlashTimerRef.current);
      wrongFlashTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  // Nạp lại trạng thái mỗi khi chuyển sang từ mới hoặc ván mới
  useEffect(() => {
    if (!currentItem) return;
    const init = buildInitialPlacement(currentItem);
    setBankOrder(currentItem.tiles);
    setPlacedTileIds(init.placed);
    setLockedSlots(init.locked);
    setWordStatus('playing');
    setWordWrongAttempts(0);
    setWordHintsUsed(0);
    setShowMeaningCue(false);
    setWordTimeLeft(HARD_WORD_TIME_LIMIT_SEC);

    if (promptMode === 'audio_to_word') {
      speakEnglishWord(currentItem.card.word, 0.9);
    }
  }, [currentItem, promptMode, roundSeed]);

  const startNewRound = useCallback(
    (nextDiff?: WordScrambleDifficulty, nextMode?: WordScramblePromptMode) => {
      clearTimers();
      if (nextDiff) setDifficulty(nextDiff);
      if (nextMode) setPromptMode(nextMode);
      setCurrentIndex(0);
      setScore(0);
      setStreak(0);
      setSolvedCleanCount(0);
      setTotalWrongAttempts(0);
      setMissedWords([]);
      setElapsedSec(0);
      setWordTimeLeft(HARD_WORD_TIME_LIMIT_SEC);
      setWordStatus('playing');
      setWordWrongAttempts(0);
      setWordHintsUsed(0);
      setShowMeaningCue(false);
      setFinishedResult(null);
      submittedRef.current = false;
      setRoundSeed((s) => s + 1);
    },
    [clearTimers]
  );

  // Đồng hồ tổng ván chơi
  useEffect(() => {
    if (finishedResult || deck.length === 0) return;
    const id = window.setInterval(() => {
      setElapsedSec((t) => t + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [finishedResult, deck.length, roundSeed]);

  const finalizeGame = useCallback(
    (finalScore: number, finalMissed: string[], finalWrong: number, finalClean: number) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      clearTimers();
      const totalItems = Math.max(1, deck.length);
      const uniqueMissed = Array.from(new Set(finalMissed.filter(Boolean)));
      const accuracy = Math.max(
        0,
        Math.min(100, Math.round((finalClean / Math.max(totalItems, finalClean + finalWrong)) * 100))
      );
      const durationSeconds = Math.max(1, elapsedSec);
      const isNewBest = bestScore == null || finalScore > bestScore;

      setFinishedResult({
        score: finalScore,
        durationSeconds,
        accuracy,
        missedWords: uniqueMissed,
        isNewBest,
      });

      onCompleteSession({
        score: finalScore,
        durationSeconds,
        accuracy,
        missedWords: uniqueMissed,
      });
    },
    [bestScore, clearTimers, deck.length, elapsedSec, onCompleteSession]
  );

  const advanceOrFinish = useCallback(
    (nextScore: number, nextMissed: string[], nextWrong: number, nextClean: number) => {
      clearTimers();
      if (currentIndex + 1 >= deck.length) {
        finalizeGame(nextScore, nextMissed, nextWrong, nextClean);
      } else {
        setCurrentIndex((i) => i + 1);
      }
    },
    [clearTimers, currentIndex, deck.length, finalizeGame]
  );

  const revealAnswer = useCallback(
    (reason: 'skip' | 'timeout') => {
      if (!currentItem || wordStatus !== 'playing') return;
      clearTimers();
      const nextMissed = missedWords.includes(currentItem.card.word)
        ? missedWords
        : [...missedWords, currentItem.card.word];
      setMissedWords(nextMissed);
      setStreak(0);
      setWordStatus('revealed');
      setShowMeaningCue(true);

      // Xếp lại đúng thứ tự các chữ để học sinh nhìn trực quan
      const used = new Set<string>();
      const correctPlaced = currentItem.targetLetters.split('').map((ch) => {
        const match = currentItem.tiles.find((t) => t.char === ch && !used.has(t.id));
        if (match) {
          used.add(match.id);
          return match.id;
        }
        return null;
      });
      setPlacedTileIds(correctPlaced);
      setLockedSlots(correctPlaced.map(() => true));

      if (soundEnabled || promptMode === 'audio_to_word') {
        speakEnglishWord(currentItem.card.word, 0.9);
      }

      if (reason === 'timeout') {
        setTotalWrongAttempts((w) => w + 1);
      }
    },
    [clearTimers, currentItem, missedWords, promptMode, soundEnabled, wordStatus]
  );

  // Đồng hồ đếm ngược 25s cho chế độ Khó
  useEffect(() => {
    if (difficulty !== 'hard' || finishedResult || wordStatus !== 'playing' || !currentItem) {
      return;
    }
    const id = window.setInterval(() => {
      setWordTimeLeft((t) => {
        if (t <= 1) {
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [currentItem, difficulty, finishedResult, wordStatus]);

  useEffect(() => {
    if (difficulty === 'hard' && wordTimeLeft === 0 && wordStatus === 'playing' && currentItem) {
      revealAnswer('timeout');
    }
  }, [currentItem, difficulty, revealAnswer, wordStatus, wordTimeLeft]);

  const checkAnswer = useCallback(
    (candidateIds: Array<string | null>) => {
      if (!currentItem || wordStatus !== 'playing') return;
      if (candidateIds.some((id) => !id)) return;

      const guess = candidateIds
        .map((id) => (id ? tileById.get(id)?.char ?? '' : ''))
        .join('')
        .toUpperCase();

      if (guess === currentItem.targetLetters) {
        const gained = computeWordScrambleScore({
          wordLength: currentItem.targetLetters.length,
          wrongAttempts: wordWrongAttempts,
          hintsUsed: wordHintsUsed,
          streak,
          difficulty,
        });
        const nextScore = score + gained;
        const nextStreak = streak + 1;
        const nextClean = wordWrongAttempts === 0 ? solvedCleanCount + 1 : solvedCleanCount;

        setScore(nextScore);
        setStreak(nextStreak);
        setSolvedCleanCount(nextClean);
        setWordStatus('correct');
        setLockedSlots(candidateIds.map(() => true));

        if (soundEnabled || promptMode === 'audio_to_word') {
          speakEnglishWord(currentItem.card.word, 0.92);
        }

        autoAdvanceTimerRef.current = window.setTimeout(() => {
          advanceOrFinish(nextScore, missedWords, totalWrongAttempts, nextClean);
        }, 950);
      } else {
        const nextWordWrong = wordWrongAttempts + 1;
        const nextTotalWrong = totalWrongAttempts + 1;
        const nextMissed = missedWords.includes(currentItem.card.word)
          ? missedWords
          : [...missedWords, currentItem.card.word];

        setWordWrongAttempts(nextWordWrong);
        setTotalWrongAttempts(nextTotalWrong);
        setMissedWords(nextMissed);
        setStreak(0);
        setWordStatus('wrong');

        if (wrongFlashTimerRef.current !== null) {
          window.clearTimeout(wrongFlashTimerRef.current);
        }
        wrongFlashTimerRef.current = window.setTimeout(() => {
          setWordStatus((prev) => (prev === 'wrong' ? 'playing' : prev));
        }, 650);
      }
    },
    [
      advanceOrFinish,
      currentItem,
      difficulty,
      missedWords,
      promptMode,
      score,
      solvedCleanCount,
      soundEnabled,
      streak,
      tileById,
      totalWrongAttempts,
      wordHintsUsed,
      wordStatus,
      wordWrongAttempts,
    ]
  );

  const placeTile = useCallback(
    (tileId: string) => {
      if (!currentItem || wordStatus !== 'playing') return;
      if (usedTileIdSet.has(tileId)) return;

      const emptyIdx = placedTileIds.findIndex((id, idx) => id === null && !lockedSlots[idx]);
      if (emptyIdx === -1) return;

      const next = [...placedTileIds];
      next[emptyIdx] = tileId;
      setPlacedTileIds(next);

      if (next.every((id) => id !== null)) {
        checkAnswer(next);
      }
    },
    [checkAnswer, currentItem, lockedSlots, placedTileIds, usedTileIdSet, wordStatus]
  );

  const removeSlot = useCallback(
    (slotIdx: number) => {
      if (wordStatus !== 'playing' && wordStatus !== 'wrong') return;
      if (lockedSlots[slotIdx] || !placedTileIds[slotIdx]) return;
      const next = [...placedTileIds];
      next[slotIdx] = null;
      setPlacedTileIds(next);
      if (wordStatus === 'wrong') setWordStatus('playing');
    },
    [lockedSlots, placedTileIds, wordStatus]
  );

  const clearUnlocked = useCallback(() => {
    if (wordStatus !== 'playing' && wordStatus !== 'wrong') return;
    setPlacedTileIds((prev) => prev.map((id, idx) => (lockedSlots[idx] ? id : null)));
    if (wordStatus === 'wrong') setWordStatus('playing');
  }, [lockedSlots, wordStatus]);

  const shuffleBank = useCallback(() => {
    if (!currentItem || wordStatus !== 'playing') return;
    setBankOrder((prev) => shuffleArray(prev));
  }, [currentItem, wordStatus]);

  const handleHint = useCallback(() => {
    if (!currentItem || (wordStatus !== 'playing' && wordStatus !== 'wrong')) return;
    if (wordHintsUsed >= maxHintsPerWord) return;

    // Tìm ô đầu tiên chưa bị khóa mà đang trống hoặc đang đặt sai chữ
    const targetIdx = currentItem.targetLetters.split('').findIndex((expectedChar, idx) => {
      if (lockedSlots[idx]) return false;
      const placedId = placedTileIds[idx];
      const placedChar = placedId ? tileById.get(placedId)?.char : null;
      return placedChar !== expectedChar;
    });

    if (targetIdx === -1) return;
    const expectedChar = currentItem.targetLetters[targetIdx];

    // Tìm 1 tile mang đúng chữ cái đó (ưu tiên tile chưa dùng; nếu không có thì lấy từ ô chưa khóa khác)
    const freeTile = currentItem.tiles.find(
      (t) => t.char === expectedChar && !usedTileIdSet.has(t.id)
    );

    const nextPlaced = [...placedTileIds];
    const nextLocked = [...lockedSlots];

    if (freeTile) {
      nextPlaced[targetIdx] = freeTile.id;
    } else {
      const donorIdx = nextPlaced.findIndex(
        (id, idx) =>
          idx !== targetIdx && !nextLocked[idx] && id !== null && tileById.get(id)?.char === expectedChar
      );
      if (donorIdx === -1) return;
      const donorTileId = nextPlaced[donorIdx];
      nextPlaced[donorIdx] = nextPlaced[targetIdx];
      nextPlaced[targetIdx] = donorTileId;
    }

    nextLocked[targetIdx] = true;
    setPlacedTileIds(nextPlaced);
    setLockedSlots(nextLocked);
    setWordHintsUsed((h) => h + 1);
    setWordStatus('playing');

    if (nextPlaced.every((id) => id !== null)) {
      checkAnswer(nextPlaced);
    }
  }, [
    checkAnswer,
    currentItem,
    lockedSlots,
    maxHintsPerWord,
    placedTileIds,
    tileById,
    usedTileIdSet,
    wordHintsUsed,
    wordStatus,
  ]);

  // Hỗ trợ gõ bàn phím trực tiếp (A–Z, Backspace, Enter)
  useEffect(() => {
    if (finishedResult || !currentItem) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Enter') {
        if (wordStatus === 'revealed' || wordStatus === 'correct') {
          e.preventDefault();
          advanceOrFinish(score, missedWords, totalWrongAttempts, solvedCleanCount);
        } else if (wordStatus === 'playing' && placedTileIds.every((id) => id !== null)) {
          e.preventDefault();
          checkAnswer(placedTileIds);
        }
        return;
      }

      if (wordStatus !== 'playing' && wordStatus !== 'wrong') return;

      if (e.key === 'Backspace') {
        e.preventDefault();
        for (let i = placedTileIds.length - 1; i >= 0; i--) {
          if (!lockedSlots[i] && placedTileIds[i] !== null) {
            removeSlot(i);
            break;
          }
        }
        return;
      }

      if (/^[a-zA-Z]$/.test(e.key)) {
        const upper = e.key.toUpperCase();
        const match = bankOrder.find((t) => t.char === upper && !usedTileIdSet.has(t.id));
        if (match) {
          e.preventDefault();
          placeTile(match.id);
        } else {
          setWrongKeyFlash(true);
          window.setTimeout(() => setWrongKeyFlash(false), 260);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    advanceOrFinish,
    bankOrder,
    checkAnswer,
    currentItem,
    finishedResult,
    lockedSlots,
    missedWords,
    placeTile,
    placedTileIds,
    removeSlot,
    score,
    solvedCleanCount,
    totalWrongAttempts,
    usedTileIdSet,
    wordStatus,
  ]);

  if (deck.length === 0) {
    return (
      <div className="bg-white border border-amber-200 rounded-2xl p-8 text-center space-y-3">
        <p className="text-sm font-bold text-slate-900">
          Chưa đủ từ phù hợp (2–18 chữ cái) để tạo bàn Word Scramble.
        </p>
        <button
          type="button"
          onClick={onBackToArcade}
          className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
        >
          Quay lại chọn trò chơi
        </button>
      </div>
    );
  }

  if (finishedResult) {
    return (
      <GameSummaryCard
        gameTitle="Xếp chữ (Word Scramble)"
        score={finishedResult.score}
        durationLabel={formatTimeSec(finishedResult.durationSeconds)}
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

  if (!currentItem) return null;

  const card = currentItem.card;
  const maskedSentence =
    promptMode === 'cloze_to_word'
      ? maskWordInExampleSentence(card.example_sentence || '', card.word)
      : '';
  const allFilled = placedTileIds.length > 0 && placedTileIds.every((id) => id !== null);
  const canHint =
    (wordStatus === 'playing' || wordStatus === 'wrong') && wordHintsUsed < maxHintsPerWord;
  const progressPct = Math.round(((currentIndex + (wordStatus === 'correct' || wordStatus === 'revealed' ? 1 : 0)) / deck.length) * 100);
  const timePct = Math.max(0, Math.min(100, Math.round((wordTimeLeft / HARD_WORD_TIME_LIMIT_SEC) * 100)));

  return (
    <div className="space-y-4">
      <style>{`
        @keyframes wsShake {
          0%, 100% { transform: translateX(0); }
          20%, 60% { transform: translateX(-6px); }
          40%, 80% { transform: translateX(6px); }
        }
        .ws-shake { animation: wsShake 0.4s ease-in-out; }
      `}</style>

      {/* Thanh điều khiển chế độ & độ khó */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 p-0.5 rounded-xl border border-slate-200">
            {(
              [
                ['easy', 'Dễ (6 từ)'],
                ['medium', 'Vừa (8 từ)'],
                ['hard', 'Khó (25s)'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => startNewRound(key)}
                className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                  difficulty === key
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="inline-flex bg-slate-100 p-0.5 rounded-xl border border-slate-200">
            {(
              [
                ['meaning_to_word', 'Theo nghĩa'],
                ['cloze_to_word', 'Điền câu'],
                ['audio_to_word', 'Nghe âm'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => startNewRound(undefined, key)}
                className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                  promptMode === key
                    ? 'bg-white text-teal-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-bold">
            Từ {currentIndex + 1}/{deck.length}
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-50 text-sky-800 border border-sky-200 font-bold">
            <Clock className="w-3.5 h-3.5" />
            {formatTimeSec(elapsedSec)}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-extrabold">
            {score} đ
          </span>
          {streak >= 2 ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-300 font-extrabold">
              <Flame className="w-3.5 h-3.5 text-amber-600" />
              x{streak}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => startNewRound()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
            title="Chơi ván mới"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Ván mới</span>
          </button>
        </div>
      </div>

      {/* Bàn chơi chính */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        {/* Thanh tiến độ */}
        <div className="h-1.5 w-full bg-slate-100">
          <div
            className="h-full bg-gradient-to-r from-indigo-500 to-teal-500 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Đếm ngược cho chế độ Khó */}
        {difficulty === 'hard' && wordStatus === 'playing' ? (
          <div className="px-4 sm:px-6 pt-3 flex items-center gap-2.5">
            <span
              className={`text-xs font-extrabold tabular-nums w-9 ${
                wordTimeLeft <= 5
                  ? 'text-rose-600'
                  : wordTimeLeft <= 10
                  ? 'text-amber-600'
                  : 'text-slate-600'
              }`}
            >
              {wordTimeLeft}s
            </span>
            <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${
                  wordTimeLeft <= 5
                    ? 'bg-rose-500'
                    : wordTimeLeft <= 10
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${timePct}%` }}
              />
            </div>
          </div>
        ) : null}

        <div className="p-5 sm:p-7 space-y-6">
          {/* Gợi ý câu hỏi */}
          <div className="text-center space-y-3 max-w-2xl mx-auto">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {card.part_of_speech ? (
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-xs font-bold text-indigo-700">
                  {card.part_of_speech}
                </span>
              ) : null}
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-600">
                {describeWordCharCountHint(card.word)}
              </span>
              {difficulty === 'easy' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
                  <Sparkles className="w-3 h-3" />
                  Mở sẵn chữ đầu
                </span>
              ) : null}
            </div>

            {promptMode === 'meaning_to_word' ? (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Xếp lại chữ cái thành từ tiếng Anh có nghĩa:
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-snug">
                  {card.toeic_meaning}
                </h2>
              </div>
            ) : promptMode === 'cloze_to_word' ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Điền từ còn thiếu trong câu:
                </p>
                <p className="text-base sm:text-lg font-bold text-slate-900 leading-relaxed bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
                  {maskedSentence || card.toeic_meaning}
                </p>
                {showMeaningCue ? (
                  <p className="text-sm font-semibold text-emerald-800">
                    Nghĩa: {card.toeic_meaning}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowMeaningCue(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>Hiện nghĩa tiếng Việt</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Nghe phát âm và xếp đúng chính tả:
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => speakEnglishWord(card.word, 0.92)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold shadow-xs"
                  >
                    <Volume2 className="w-4 h-4" />
                    <span>Nghe lại</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => speakEnglishWord(card.word, 0.68)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold"
                  >
                    <span>Nghe chậm 0.7x</span>
                  </button>
                </div>
                {showMeaningCue ? (
                  <p className="text-sm font-semibold text-emerald-800">
                    Nghĩa: {card.toeic_meaning}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowMeaningCue(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>Hiện nghĩa gợi ý</span>
                  </button>
                )}
              </div>
            )}

            {card.media_url && promptMode === 'meaning_to_word' ? (
              <div className="flex justify-center pt-1">
                <VocabMediaPreview
                  cardId={card.id}
                  variant="thumbnail"
                  lazyPlay
                  mediaUrl={card.media_url}
                  mediaType={card.media_type}
                  alt={card.toeic_meaning}
                  className="h-24 w-32 rounded-xl border border-slate-200 object-cover bg-slate-50"
                />
              </div>
            ) : null}
          </div>

          {/* Ô đáp án */}
          <div
            className={`flex flex-wrap items-center justify-center gap-y-3 gap-x-2 min-h-[3.5rem] ${
              wordStatus === 'wrong' ? 'ws-shake' : ''
            }`}
            aria-label="Ô xếp đáp án"
          >
            {wordGroups.map((group, gIdx) => (
              <React.Fragment key={`grp-${gIdx}`}>
                {group.separatorBefore ? (
                  <span
                    className={`px-1 text-lg font-bold text-slate-400 select-none ${
                      group.separatorBefore === ' ' ? 'w-4' : ''
                    }`}
                    aria-hidden="true"
                  >
                    {group.separatorBefore === ' ' ? '' : group.separatorBefore}
                  </span>
                ) : null}
                <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
                  {group.items.map((slot) => {
                    const idx = slot.letterIndex;
                    const placedId = placedTileIds[idx];
                    const tile = placedId ? tileById.get(placedId) : null;
                    const isLocked = lockedSlots[idx];

                    let slotClass =
                      'bg-slate-50 border-dashed border-slate-300 text-slate-400 hover:border-indigo-300';
                    if (wordStatus === 'correct') {
                      slotClass =
                        'bg-emerald-100 border-emerald-500 text-emerald-950 shadow-xs';
                    } else if (wordStatus === 'revealed') {
                      slotClass =
                        'bg-amber-100 border-amber-400 text-amber-950';
                    } else if (wordStatus === 'wrong' && tile && !isLocked) {
                      slotClass =
                        'bg-rose-100 border-rose-500 text-rose-900';
                    } else if (isLocked && tile) {
                      slotClass =
                        'bg-indigo-100 border-indigo-400 text-indigo-950 cursor-default';
                    } else if (tile) {
                      slotClass =
                        'bg-white border-indigo-500 text-slate-900 shadow-xs hover:bg-indigo-50 cursor-pointer';
                    }

                    return (
                      <button
                        key={`slot-${idx}`}
                        type="button"
                        disabled={!tile || isLocked || wordStatus === 'correct' || wordStatus === 'revealed'}
                        onClick={() => removeSlot(idx)}
                        aria-label={tile ? `Gỡ chữ ${tile.char}` : `Ô trống ${idx + 1}`}
                        className={`w-10 h-11 sm:w-12 sm:h-13 rounded-xl border-2 text-lg sm:text-xl font-extrabold flex items-center justify-center transition-all select-none ${slotClass}`}
                      >
                        {tile?.char ?? ''}
                      </button>
                    );
                  })}
                </div>
              </React.Fragment>
            ))}
          </div>

          {/* Phản hồi trạng thái */}
          <div className="min-h-[1.75rem] flex items-center justify-center text-center">
            {wordStatus === 'correct' ? (
              <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                <span>Chính xác! {card.word}</span>
              </div>
            ) : wordStatus === 'wrong' ? (
              <div className="inline-flex items-center gap-1.5 text-sm font-bold text-rose-600">
                <XCircle className="w-4 h-4" />
                <span>Chưa đúng thứ tự — bấm vào ô để sửa hoặc Xóa hết thử lại nhé!</span>
              </div>
            ) : wordStatus === 'revealed' ? (
              <div className="flex flex-wrap items-center justify-center gap-2 text-sm font-bold text-amber-800">
                <span>
                  Đáp án đúng: <b className="text-slate-950">{card.word}</b> ({card.toeic_meaning})
                </span>
                <button
                  type="button"
                  onClick={() => speakEnglishWord(card.word, 0.9)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-amber-300 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Nghe</span>
                </button>
              </div>
            ) : (
              <p className={`text-xs transition-colors ${wrongKeyFlash ? 'text-rose-600 font-semibold' : 'text-slate-500'}`}>
                {wrongKeyFlash
                  ? 'Không có chữ cái đó trong ngân hàng chữ!'
                  : 'Nhấp thẻ chữ bên dưới hoặc gõ bàn phím A–Z · Backspace để xóa'}
              </p>
            )}
          </div>

          {/* Ngân hàng chữ cái bị xáo trộn */}
          {wordStatus !== 'correct' && wordStatus !== 'revealed' ? (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-center gap-2">
                {bankOrder.map((tile) => {
                  const isUsed = usedTileIdSet.has(tile.id);
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      disabled={isUsed}
                      onClick={() => placeTile(tile.id)}
                      aria-label={`Chọn chữ ${tile.char}`}
                      className={`w-11 h-12 sm:w-12 sm:h-13 rounded-xl border-2 text-lg sm:text-xl font-extrabold flex items-center justify-center transition-all select-none ${
                        isUsed
                          ? 'bg-slate-100 border-slate-200 text-slate-300 scale-95 cursor-default'
                          : 'bg-white border-teal-400 text-slate-900 shadow-xs hover:bg-teal-50 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer'
                      }`}
                    >
                      {tile.char}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Thanh nút hành động */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {wordStatus === 'revealed' ? (
              <button
                type="button"
                onClick={() =>
                  advanceOrFinish(score, missedWords, totalWrongAttempts, solvedCleanCount)
                }
                className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-xs"
              >
                <span>{currentIndex + 1 >= deck.length ? 'Xem tổng kết' : 'Từ tiếp theo'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : wordStatus === 'correct' ? null : (
              <>
                <button
                  type="button"
                  onClick={shuffleBank}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Trộn lại chữ</span>
                </button>

                <button
                  type="button"
                  onClick={clearUnlocked}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                >
                  <Delete className="w-3.5 h-3.5" />
                  <span>Xóa hết</span>
                </button>

                <button
                  type="button"
                  disabled={!canHint}
                  onClick={handleHint}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
                    canHint
                      ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
                      : 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
                  }`}
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  <span>
                    Gợi ý chữ
                    {difficulty !== 'easy' ? ` (${Math.max(0, maxHintsPerWord - wordHintsUsed)})` : ''}
                  </span>
                </button>

                {allFilled ? (
                  <button
                    type="button"
                    onClick={() => checkAnswer(placedTileIds)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Kiểm tra</span>
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => revealAnswer('skip')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>Bỏ qua</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
