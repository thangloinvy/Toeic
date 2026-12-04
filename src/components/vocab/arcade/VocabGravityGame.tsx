import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Flame,
  Heart,
  Pause,
  Play,
  Rocket,
  ShieldAlert,
  Sparkles,
  Volume2,
  Zap,
} from 'lucide-react';
import { VocabCardRecord } from '../../../types';
import {
  GRAVITY_SHIELD_Y,
  GRAVITY_START_Y,
  GRAVITY_TRAVEL_DIST,
  GravityDifficulty,
  GravityPromptMode,
  computeGravityDifficultyParams,
  describeWordCharCountHint,
  shuffleArray,
} from '../../../utils/vocabGames';
import {
  buildLetterMaskHint,
  checkTypedVocabAnswer,
  maskKeywordInSentence,
  speakEnglishWord,
} from '../../../utils/vocabStudy';
import { VocabMediaPreview } from '../VocabMediaPreview';
import { GameSummaryCard } from './GameSummaryCard';

interface VocabGravityGameProps {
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

interface ActiveMeteor {
  id: string;
  card: VocabCardRecord;
  xPercent: number; // 14 .. 86
  yPercent: number; // 0 .. 88
  speedPerSec: number; // % of arena height per second
  isRedTrap: boolean;
}

interface ExplosionEffect {
  id: string;
  xPercent: number;
  yPercent: number;
  word: string;
  points: number;
  isRedTrap: boolean;
}

const SHIELD_LINE_Y = GRAVITY_SHIELD_Y;

export const VocabGravityGame: React.FC<VocabGravityGameProps> = ({
  poolCards,
  allCards,
  soundEnabled,
  bestScore,
  isPreviewMode = false,
  onCompleteSession,
  onReviewMissedInFlashcard,
  onBackToArcade,
}) => {
  const [phase, setPhase] = useState<'setup' | 'playing' | 'summary'>('setup');
  const [promptMode, setPromptMode] = useState<GravityPromptMode>('meaning_to_word');
  const [difficulty, setDifficulty] = useState<GravityDifficulty>('easy');
  const [instantFire, setInstantFire] = useState(true);

  const [paused, setPaused] = useState(false);
  const [meteors, setMeteors] = useState<ActiveMeteor[]>([]);
  const [explosions, setExplosions] = useState<ExplosionEffect[]>([]);
  const [score, setScore] = useState(0);
  const [level, setLevel] = useState(1);
  const [combo, setCombo] = useState(0);
  const [lives, setLives] = useState(3);
  const [destroyedCount, setDestroyedCount] = useState(0);
  const [targetCount, setTargetCount] = useState(12);

  const [cannonInput, setCannonInput] = useState('');
  const [wrongInputFlash, setWrongInputFlash] = useState(false);

  // Impact Recovery ("Ép nhớ khi mất mạng")
  const [impactCard, setImpactCard] = useState<VocabCardRecord | null>(null);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [recoveryError, setRecoveryError] = useState(false);

  const [summaryData, setSummaryData] = useState<{
    score: number;
    durationSeconds: number;
    accuracy: number;
    missedWords: string[];
    isNewBest: boolean;
  } | null>(null);

  const cannonInputRef = useRef<HTMLInputElement | null>(null);
  const recoveryInputRef = useRef<HTMLInputElement | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);

  // Mutable simulation state for smooth real-time deltaTime requestAnimationFrame
  const simRef = useRef<{
    meteors: ActiveMeteor[];
    deckQueue: VocabCardRecord[];
    spawnTimerMs: number;
    postDestroyCooldownMs: number;
    spawnedTotal: number;
    destroyed: number;
    targetTotal: number;
    lives: number;
    score: number;
    combo: number;
    level: number;
    wrongSubmits: number;
    missedWords: Set<string>;
    activePlayMs: number;
    submitted: boolean;
  }>({
    meteors: [],
    deckQueue: [],
    spawnTimerMs: 0,
    postDestroyCooldownMs: 0,
    spawnedTotal: 0,
    destroyed: 0,
    targetTotal: 12,
    lives: 3,
    score: 0,
    combo: 0,
    level: 1,
    wrongSubmits: 0,
    missedWords: new Set<string>(),
    activePlayMs: 0,
    submitted: false,
  });

  const finishGameSession = useCallback(() => {
    const sim = simRef.current;
    if (sim.submitted) return;
    sim.submitted = true;

    const durationSeconds = Math.max(1, Math.round(sim.activePlayMs / 1000));
    const missedArr = Array.from(sim.missedWords);
    const totalAttempts = sim.destroyed + missedArr.length + sim.wrongSubmits;
    const accuracy =
      totalAttempts > 0
        ? Math.max(0, Math.min(100, (sim.destroyed / totalAttempts) * 100))
        : 100;
    const isNewBest =
      bestScore !== undefined && bestScore !== null ? sim.score > bestScore : sim.score > 0;

    setSummaryData({
      score: sim.score,
      durationSeconds,
      accuracy,
      missedWords: missedArr,
      isNewBest,
    });
    setPhase('summary');

    onCompleteSession({
      score: sim.score,
      durationSeconds,
      accuracy,
      missedWords: missedArr,
    });
  }, [bestScore, onCompleteSession]);

  const pickNextCardFromQueue = useCallback((): VocabCardRecord => {
    const sim = simRef.current;
    if (sim.deckQueue.length === 0) {
      sim.deckQueue = shuffleArray(poolCards);
    }
    // Tránh sinh 2 thiên thạch trùng cùng 1 từ đang rơi trên màn hình
    const activeIds = new Set(sim.meteors.map((m) => m.card.id));
    const nonDupIdx = sim.deckQueue.findIndex((c) => !activeIds.has(c.id));
    if (nonDupIdx >= 0) {
      const [picked] = sim.deckQueue.splice(nonDupIdx, 1);
      return picked;
    }
    return sim.deckQueue.shift() ?? poolCards[0];
  }, [poolCards]);

  const spawnMeteor = useCallback(() => {
    const sim = simRef.current;
    if (sim.spawnedTotal >= sim.targetTotal) return;
    const params = computeGravityDifficultyParams(difficulty, sim.destroyed);
    if (sim.meteors.length >= params.maxConcurrent) return;

    const card = pickNextCardFromQueue();
    if (!card) return;

    // Chọn vị trí ngang tránh đè lên thiên thạch vừa mới xuất hiện ở đỉnh
    const candidateSlots = [22, 36, 50, 64, 78];
    const topOccupied = sim.meteors.filter((m) => m.yPercent < 32).map((m) => m.xPercent);
    const freeSlots = candidateSlots.filter((slot) =>
      topOccupied.every((occ) => Math.abs(occ - slot) >= 16)
    );
    const chosenSlot =
      (freeSlots.length > 0 ? freeSlots : candidateSlots)[
        Math.floor(Math.random() * (freeSlots.length > 0 ? freeSlots.length : candidateSlots.length))
      ] +
      (Math.random() * 6 - 3);

    const isRedTrap =
      difficulty === 'hard' &&
      Boolean(card.common_trap_meaning?.trim()) &&
      Math.random() < 0.45;

    const jitter = 0.96 + Math.random() * 0.08; // ±4% để giữ đúng khung 20–22s / 14–16s / 9–11s
    const computedSpeed = Math.min(
      params.maxSpeedPerSec,
      params.baseSpeedPerSec * (isRedTrap ? 1.08 : jitter)
    );

    const newMeteor: ActiveMeteor = {
      id: `met-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      card,
      xPercent: Math.max(16, Math.min(84, chosenSlot)),
      yPercent: GRAVITY_START_Y,
      speedPerSec: computedSpeed,
      isRedTrap,
    };

    sim.meteors = [...sim.meteors, newMeteor];
    sim.spawnedTotal += 1;
    setMeteors(sim.meteors);
  }, [difficulty, pickNextCardFromQueue]);

  const startGame = useCallback(() => {
    const waveSize = Math.min(18, Math.max(10, poolCards.length * 2));
    lastFrameTimeRef.current = null;
    simRef.current = {
      meteors: [],
      deckQueue: shuffleArray(poolCards),
      spawnTimerMs: 0,
      postDestroyCooldownMs: 0,
      spawnedTotal: 0,
      destroyed: 0,
      targetTotal: waveSize,
      lives: 3,
      score: 0,
      combo: 0,
      level: 1,
      wrongSubmits: 0,
      missedWords: new Set<string>(),
      activePlayMs: 0,
      submitted: false,
    };
    setMeteors([]);
    setExplosions([]);
    setScore(0);
    setLevel(1);
    setCombo(0);
    setLives(3);
    setDestroyedCount(0);
    setTargetCount(waveSize);
    setCannonInput('');
    setPaused(false);
    setImpactCard(null);
    setRecoveryInput('');
    setRecoveryError(false);
    setSummaryData(null);
    setPhase('playing');

    // Sinh ngay thiên thạch đầu tiên
    window.setTimeout(() => {
      spawnMeteor();
      cannonInputRef.current?.focus();
    }, 60);
  }, [poolCards, spawnMeteor]);

  // Auto-focus cannon input when playing & not in Impact Recovery
  useEffect(() => {
    if (phase === 'playing' && !paused && !impactCard) {
      cannonInputRef.current?.focus();
    } else if (impactCard) {
      window.setTimeout(() => recoveryInputRef.current?.focus(), 40);
    }
  }, [phase, paused, impactCard]);

  // Reset lastFrameTimeRef whenever tab hides/returns so meteors never jump downward
  useEffect(() => {
    const onVisibilityChange = () => {
      lastFrameTimeRef.current = null;
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  // Main requestAnimationFrame loop (real-time deltaTime in seconds, independent of 60Hz/120Hz)
  useEffect(() => {
    if (phase !== 'playing' || paused || Boolean(impactCard)) {
      lastFrameTimeRef.current = null;
      return;
    }

    let rafId = 0;
    lastFrameTimeRef.current = null;

    const loop = (now: number) => {
      if (lastFrameTimeRef.current === null) {
        lastFrameTimeRef.current = now;
      }
      const deltaTime = Math.min(
        Math.max(0, (now - lastFrameTimeRef.current) / 1000),
        0.05
      );
      lastFrameTimeRef.current = now;
      const dtMs = deltaTime * 1000;

      const sim = simRef.current;
      sim.activePlayMs += dtMs;

      if (sim.postDestroyCooldownMs > 0) {
        sim.postDestroyCooldownMs = Math.max(0, sim.postDestroyCooldownMs - dtMs);
      } else {
        sim.spawnTimerMs += dtMs;
      }

      const params = computeGravityDifficultyParams(difficulty, sim.destroyed);
      if (
        sim.spawnedTotal < sim.targetTotal &&
        sim.postDestroyCooldownMs <= 0 &&
        (sim.meteors.length === 0 || sim.spawnTimerMs >= params.spawnIntervalMs)
      ) {
        if (sim.meteors.length < params.maxConcurrent) {
          sim.spawnTimerMs = 0;
          spawnMeteor();
        }
      }

      // Update meteor positions strictly by % height / second * deltaTime
      let breachedMeteor: ActiveMeteor | null = null;
      const updatedMeteors: ActiveMeteor[] = [];

      for (const m of sim.meteors) {
        const nextY = m.yPercent + m.speedPerSec * deltaTime;
        if (!breachedMeteor && nextY >= SHIELD_LINE_Y) {
          breachedMeteor = m;
        } else {
          updatedMeteors.push({ ...m, yPercent: nextY });
        }
      }

      sim.meteors = updatedMeteors;
      setMeteors(updatedMeteors);

      if (breachedMeteor) {
        lastFrameTimeRef.current = null;
        const nextLives = Math.max(0, sim.lives - 1);
        sim.lives = nextLives;
        sim.combo = 0;
        sim.missedWords.add(breachedMeteor.card.word);

        setLives(nextLives);
        setCombo(0);
        setRecoveryInput('');
        setRecoveryError(false);
        setImpactCard(breachedMeteor.card);

        if (soundEnabled) {
          speakEnglishWord(breachedMeteor.card.word, 0.9);
        }
        return; // Dừng vòng lặp cho đến khi học sinh gõ lại đúng từ trong Impact Recovery
      }

      // Kiểm tra hoàn thành toàn bộ đợt thiên thạch
      if (sim.spawnedTotal >= sim.targetTotal && sim.meteors.length === 0 && sim.lives > 0) {
        finishGameSession();
        return;
      }

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    phase,
    paused,
    impactCard,
    difficulty,
    soundEnabled,
    spawnMeteor,
    finishGameSession,
  ]);

  const destroyMeteor = useCallback(
    (target: ActiveMeteor) => {
      const sim = simRef.current;
      sim.meteors = sim.meteors.filter((m) => m.id !== target.id);
      sim.destroyed += 1;
      sim.combo += 1;

      const params = computeGravityDifficultyParams(difficulty, sim.destroyed);
      // Nếu màn hình vừa trống thiên thạch (như ở mức Dễ), cho nghỉ 0.8s trước khi rơi từ tiếp theo
      if (sim.meteors.length === 0) {
        sim.postDestroyCooldownMs = params.postDestroyDelayMs;
        sim.spawnTimerMs = 0;
      }

      const nextLevel =
        difficulty === 'easy'
          ? 1 + Math.floor(sim.destroyed / 8)
          : 1 + Math.floor(sim.destroyed / 6);
      sim.level = nextLevel;

      const comboMultiplier = Math.min(4, 1 + Math.floor((sim.combo - 1) / 2) * 0.5);
      const earned = Math.round(100 * comboMultiplier * (target.isRedTrap ? 2 : 1));
      sim.score += earned;

      setMeteors(sim.meteors);
      setDestroyedCount(sim.destroyed);
      setCombo(sim.combo);
      setLevel(nextLevel);
      setScore(sim.score);
      setCannonInput('');

      if (soundEnabled) {
        speakEnglishWord(target.card.word, 0.95);
      }

      const expId = `exp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      setExplosions((prev) => [
        ...prev,
        {
          id: expId,
          xPercent: target.xPercent,
          yPercent: target.yPercent,
          word: target.card.word,
          points: earned,
          isRedTrap: target.isRedTrap,
        },
      ]);
      window.setTimeout(() => {
        setExplosions((prev) => prev.filter((e) => e.id !== expId));
      }, 700);

      if (sim.spawnedTotal >= sim.targetTotal && sim.meteors.length === 0 && sim.lives > 0) {
        window.setTimeout(() => finishGameSession(), 320);
      }
    },
    [difficulty, soundEnabled, finishGameSession]
  );

  const findMatchingMeteor = (typed: string): ActiveMeteor | null => {
    const matches = simRef.current.meteors.filter((m) =>
      checkTypedVocabAnswer(typed, m.card.word)
    );
    if (matches.length === 0) return null;
    // Ưu tiên phá thiên thạch rơi thấp nhất (gần khiên bảo vệ nhất)
    return matches.reduce((lowest, cur) =>
      cur.yPercent > lowest.yPercent ? cur : lowest
    );
  };

  const handleCannonChange = (val: string) => {
    setCannonInput(val);
    if (instantFire && val.trim()) {
      const hit = findMatchingMeteor(val);
      if (hit) {
        destroyMeteor(hit);
      }
    }
  };

  const handleCannonSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cannonInput.trim()) return;
    const hit = findMatchingMeteor(cannonInput);
    if (hit) {
      destroyMeteor(hit);
    } else {
      simRef.current.combo = 0;
      simRef.current.wrongSubmits += 1;
      setCombo(0);
      setWrongInputFlash(true);
      window.setTimeout(() => setWrongInputFlash(false), 360);
    }
  };

  const handleRecoverySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!impactCard) return;
    if (checkTypedVocabAnswer(recoveryInput, impactCard.word)) {
      if (soundEnabled) {
        speakEnglishWord(impactCard.word, 0.95);
      }
      setImpactCard(null);
      setRecoveryInput('');
      setRecoveryError(false);

      if (simRef.current.lives <= 0) {
        finishGameSession();
      } else if (
        simRef.current.spawnedTotal >= simRef.current.targetTotal &&
        simRef.current.meteors.length === 0
      ) {
        finishGameSession();
      }
    } else {
      setRecoveryError(true);
    }
  };

  if (phase === 'summary' && summaryData) {
    return (
      <GameSummaryCard
        gameTitle="Thiên thạch (Gravity)"
        score={summaryData.score}
        durationLabel={`${summaryData.durationSeconds}s`}
        accuracy={summaryData.accuracy}
        isNewPersonalBest={summaryData.isNewBest}
        isPreviewMode={isPreviewMode}
        missedWords={summaryData.missedWords}
        allCards={allCards}
        onPlayAgain={startGame}
        onReviewMissedInFlashcard={onReviewMissedInFlashcard}
        onBackToArcade={onBackToArcade}
      />
    );
  }

  if (phase === 'setup') {
    return (
      <div className="rounded-3xl bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-900 text-white p-6 sm:p-8 border border-indigo-900/60 shadow-lg space-y-6">
        <div className="text-center space-y-2 max-w-xl mx-auto">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-300">
            <Rocket className="w-6 h-6" />
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            Trạm Phòng Thủ Thiên Thạch (Gravity)
          </h2>
          <p className="text-xs sm:text-sm text-indigo-200/80">
            Gõ nhanh từ tiếng Anh trước khi thiên thạch chạm vạch khiên bảo vệ. Nếu để rơi, hệ thống sẽ tạm dừng để bạn gõ lại từ đó giúp khắc sâu trí nhớ!
          </p>
        </div>

        <div className="max-w-xl mx-auto space-y-4 bg-white/5 border border-white/10 rounded-2xl p-5">
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wide text-indigo-300">
              1. Nội dung trên thiên thạch
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPromptMode('meaning_to_word')}
                className={`p-3 rounded-xl border text-left text-xs transition-all ${
                  promptMode === 'meaning_to_word'
                    ? 'bg-indigo-600/40 border-indigo-400 text-white font-bold'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                }`}
              >
                <div>Nghĩa TOEIC (+ Ảnh) → Gõ từ Anh</div>
                <div className="text-[11px] font-normal text-indigo-200/80 mt-0.5">
                  Mặc định • Luyện nhớ từ chủ động nhanh
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPromptMode('cloze_to_word')}
                className={`p-3 rounded-xl border text-left text-xs transition-all ${
                  promptMode === 'cloze_to_word'
                    ? 'bg-indigo-600/40 border-indigo-400 text-white font-bold'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                }`}
              >
                <div>Câu ví dụ khuyết từ (_______)</div>
                <div className="text-[11px] font-normal text-indigo-200/80 mt-0.5">
                  Đoán từ qua ngữ cảnh câu ETS thật
                </div>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wide text-indigo-300">
              2. Độ khó
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['easy', 'Dễ (Khuyên dùng)', 'Rơi chậm 20–22s • 1 từ/lượt + Gợi ý chữ'],
                  ['medium', 'Trung bình', 'Rơi 14–16s • Tối đa 2 thiên thạch'],
                  ['hard', 'Khó (x2 Bẫy)', 'Rơi 9–11s + Thiên thạch đỏ bẫy nghĩa'],
                ] as const
              ).map(([id, title, desc]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDifficulty(id)}
                  className={`p-2.5 rounded-xl border text-left text-xs transition-all ${
                    difficulty === id
                      ? 'bg-emerald-500/25 border-emerald-400 text-white font-bold'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <div>{title}</div>
                  <div className="text-[10px] font-normal text-slate-300/80 mt-0.5">
                    {desc}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-indigo-100 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={instantFire}
              onChange={() => setInstantFire((v) => !v)}
              className="rounded border-indigo-400 text-indigo-500 focus:ring-indigo-500"
            />
            <span>Tự động bắn nổ ngay khi gõ khớp chính xác (không cần chờ nhấn Enter)</span>
          </label>
        </div>

        <div className="flex justify-center gap-3">
          <button
            type="button"
            onClick={startGame}
            className="inline-flex items-center gap-2 px-7 py-3 text-sm font-extrabold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-2xl shadow-lg shadow-emerald-500/20 transition-all"
          >
            <Zap className="w-4 h-4" />
            <span>Bắt đầu ván chơi</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-3xl overflow-hidden border border-indigo-900/80 bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-900 text-white shadow-xl">
      <style>{`
        @keyframes gravityExplosionPop {
          0% { opacity: 1; transform: translate(-50%, -50%) scale(0.75); }
          50% { opacity: 1; transform: translate(-50%, -65%) scale(1.15); }
          100% { opacity: 0; transform: translate(-50%, -95%) scale(1.3); }
        }
      `}</style>

      {/* Top Space HUD */}
      <div className="px-4 py-3 bg-slate-950/80 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="px-3 py-1 rounded-xl bg-white/10 font-extrabold tabular-nums">
            Điểm: <span className="text-emerald-400">{score}</span>
          </div>
          <div className="px-2.5 py-1 rounded-xl bg-indigo-500/20 border border-indigo-400/30 font-bold text-indigo-200 tabular-nums">
            Level {level}
          </div>
          {combo >= 2 ? (
            <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-500/20 border border-amber-400/40 font-extrabold text-amber-300">
              <Flame className="w-3.5 h-3.5" />
              <span>Combo x{combo}</span>
            </div>
          ) : null}
          <div className="text-slate-400 tabular-nums">
            Đã hạ: <b className="text-white">{destroyedCount}</b>/{targetCount}
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* 3 Shields / Hearts */}
          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-950/60 border border-rose-500/30">
            {[0, 1, 2].map((idx) => (
              <Heart
                key={idx}
                className={`w-4 h-4 transition-all ${
                  idx < lives
                    ? 'text-rose-500 fill-rose-500'
                    : 'text-slate-700'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            disabled={Boolean(impactCard)}
            onClick={() => setPaused((p) => !p)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold disabled:opacity-40"
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{paused ? 'Tiếp tục' : 'Tạm dừng'}</span>
          </button>
        </div>
      </div>

      {/* Arena Canvas Container */}
      <div className="relative h-[430px] sm:h-[470px] w-full overflow-hidden select-none">
        {/* Decorative subtle starfield */}
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-25 pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(1.5px 1.5px at 18% 24%, white, transparent), radial-gradient(1px 1px at 62% 16%, white, transparent), radial-gradient(1.5px 1.5px at 82% 48%, white, transparent), radial-gradient(1px 1px at 35% 68%, white, transparent), radial-gradient(1.5px 1.5px at 74% 76%, white, transparent)',
          }}
        />

        {/* Falling Meteors */}
        {meteors.map((m) => {
          const clozeText =
            promptMode === 'cloze_to_word' && m.card.example_sentence?.trim()
              ? maskKeywordInSentence(m.card.example_sentence, m.card.word)
              : null;
          const progressRatio =
            (m.yPercent - GRAVITY_START_Y) / GRAVITY_TRAVEL_DIST;
          const showEasyFirstLetterHint =
            difficulty === 'easy' && progressRatio >= 0.65;

          return (
            <div
              key={m.id}
              style={{
                left: `${m.xPercent}%`,
                top: `${m.yPercent}%`,
                transform: 'translate(-50%, 0)',
              }}
              className={`absolute max-w-[240px] sm:max-w-[275px] px-3.5 py-2.5 rounded-2xl border shadow-lg backdrop-blur-xs transition-colors ${
                m.isRedTrap
                  ? 'bg-rose-950/90 border-rose-400 text-rose-50 shadow-rose-500/25'
                  : 'bg-slate-900/90 border-indigo-400/60 text-white shadow-indigo-500/20'
              }`}
            >
              <div className="flex items-start gap-2">
                {promptMode === 'meaning_to_word' && m.card.media_url ? (
                  <div className="shrink-0">
                    <VocabMediaPreview
                      cardId={m.card.id}
                      variant="thumbnail"
                      mediaUrl={m.card.media_url}
                      mediaType={m.card.media_type}
                      alt=""
                      className="h-9 w-11 rounded-md object-cover border border-white/20"
                    />
                  </div>
                ) : null}

                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {m.isRedTrap ? (
                      <span className="px-1.5 py-0.5 rounded bg-rose-500 text-[9px] font-extrabold uppercase text-white">
                        x2 Điểm
                      </span>
                    ) : null}
                    {m.card.part_of_speech ? (
                      <span className="text-[10px] font-semibold text-indigo-300">
                        {m.card.part_of_speech}
                      </span>
                    ) : null}
                    {difficulty === 'easy' ? (
                      <span className="text-[10px] font-semibold text-emerald-300/90 bg-emerald-500/15 border border-emerald-400/25 px-1.5 py-0.2 rounded">
                        {describeWordCharCountHint(m.card.word)}
                      </span>
                    ) : null}
                  </div>

                  <div className="text-xs sm:text-sm font-bold leading-snug line-clamp-2">
                    {clozeText || m.card.toeic_meaning}
                  </div>

                  {showEasyFirstLetterHint ? (
                    <div className="text-[11px] font-mono font-bold text-amber-300 tracking-wide pt-0.5">
                      Gợi ý: {buildLetterMaskHint(m.card.word)}
                    </div>
                  ) : null}

                  {m.isRedTrap && m.card.common_trap_meaning ? (
                    <div className="text-[10px] text-rose-300 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span className="truncate">
                        Bẫy: {m.card.common_trap_meaning}
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}

        {/* Explosion Bursts */}
        {explosions.map((exp) => (
          <div
            key={exp.id}
            style={{
              left: `${exp.xPercent}%`,
              top: `${exp.yPercent}%`,
              animation: 'gravityExplosionPop 0.68s ease-out forwards',
            }}
            className="absolute pointer-events-none text-center z-20"
          >
            <div className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-400 text-slate-950 text-xs font-extrabold shadow-lg">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{exp.word}</span>
              <span>+{exp.points}</span>
            </div>
          </div>
        ))}

        {/* Shield Energy Line */}
        <div
          style={{ top: `${SHIELD_LINE_Y}%` }}
          className="absolute inset-x-0 border-t-2 border-dashed border-cyan-400/60 shadow-[0_0_16px_rgba(34,211,238,0.45)] flex justify-center"
        >
          <span className="-mt-2.5 px-2.5 py-0.5 rounded-full bg-slate-950 border border-cyan-400/50 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
            Vạch Khiên Bảo Vệ
          </span>
        </div>

        {/* Pause Overlay */}
        {paused && !impactCard ? (
          <div className="absolute inset-0 z-20 bg-slate-950/75 backdrop-blur-xs flex flex-col items-center justify-center gap-3">
            <div className="text-lg font-extrabold">Đang tạm dừng ván chơi</div>
            <button
              type="button"
              onClick={() => setPaused(false)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-400 text-slate-950 text-xs font-extrabold"
            >
              <Play className="w-4 h-4" />
              <span>Tiếp tục chiến đấu</span>
            </button>
          </div>
        ) : null}

        {/* Impact Recovery Overlay ("Ép nhớ khi mất mạng") */}
        {impactCard ? (
          <div className="absolute inset-0 z-30 bg-slate-950/88 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="max-w-md w-full bg-slate-900 border-2 border-rose-500 rounded-2xl p-5 space-y-3.5 shadow-2xl text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase text-rose-400">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Thiên thạch chạm khiên! Còn {lives} mạng</span>
                </span>
                <button
                  type="button"
                  onClick={() => speakEnglishWord(impactCard.word, 0.9)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/40 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/30"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Nghe phát âm</span>
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
                <div className="text-xs text-slate-300">
                  Nghĩa công sở TOEIC:{' '}
                  <b className="text-emerald-300">{impactCard.toeic_meaning}</b>
                </div>
                <div className="flex items-baseline gap-2 pt-0.5">
                  <span className="text-2xl font-extrabold text-amber-300 tracking-tight">
                    {impactCard.word}
                  </span>
                  {impactCard.part_of_speech ? (
                    <span className="text-xs text-slate-400">
                      ({impactCard.part_of_speech})
                    </span>
                  ) : null}
                </div>
                {impactCard.example_sentence ? (
                  <p className="text-[11px] text-slate-300 italic pt-1 leading-relaxed">
                    &ldquo;{impactCard.example_sentence}&rdquo;
                  </p>
                ) : null}
              </div>

              <form onSubmit={handleRecoverySubmit} className="space-y-2">
                <label className="block text-xs font-semibold text-indigo-200">
                  Gõ lại chính xác từ <b className="text-amber-300">{impactCard.word}</b> để sửa khiên và tiếp tục:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={recoveryInputRef}
                    type="text"
                    value={recoveryInput}
                    onChange={(e) => {
                      setRecoveryInput(e.target.value);
                      if (recoveryError) setRecoveryError(false);
                    }}
                    placeholder={`Gõ "${impactCard.word}"...`}
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    className={`flex-1 px-3.5 py-2 text-sm font-bold rounded-xl bg-slate-950 border text-white focus:outline-none ${
                      recoveryError
                        ? 'border-rose-500 ring-2 ring-rose-500/40'
                        : 'border-indigo-400 focus:ring-2 focus:ring-indigo-500'
                    }`}
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-extrabold shrink-0"
                  >
                    Tiếp tục
                  </button>
                </div>
                {recoveryError ? (
                  <p className="text-[11px] font-semibold text-rose-400">
                    Chưa khớp chính tả, hãy gõ lại đúng từ &ldquo;{impactCard.word}&rdquo;.
                  </p>
                ) : null}
              </form>
            </div>
          </div>
        ) : null}
      </div>

      {/* Bottom Laser Cannon Input */}
      <form
        onSubmit={handleCannonSubmit}
        className="p-3.5 bg-slate-950 border-t border-white/10 flex items-center gap-2.5"
      >
        <input
          ref={cannonInputRef}
          type="text"
          disabled={paused || Boolean(impactCard)}
          value={cannonInput}
          onChange={(e) => handleCannonChange(e.target.value)}
          placeholder="Gõ từ tiếng Anh để bắn hạ thiên thạch..."
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className={`flex-1 px-4 py-2.5 rounded-xl bg-slate-900 border text-sm sm:text-base font-bold text-white placeholder-slate-500 focus:outline-none transition-all ${
            wrongInputFlash
              ? 'border-rose-500 ring-2 ring-rose-500/40'
              : 'border-indigo-500/60 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/30'
          }`}
        />
        <button
          type="submit"
          disabled={paused || Boolean(impactCard) || !cannonInput.trim()}
          className="px-5 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 text-slate-950 text-xs sm:text-sm font-extrabold shrink-0"
        >
          Bắn (Enter)
        </button>
      </form>
    </div>
  );
};
