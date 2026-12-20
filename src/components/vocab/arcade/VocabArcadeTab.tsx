import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { lazyWithRetry } from '../../../utils/lazyWithRetry';
import { preloadAuditionAssets } from '../../../utils/auditionAssetPreload';
import {
  ArrowLeft,
  Award,
  BookOpen,
  Clock,
  Gamepad2,
  Grid3X3,
  Music2,
  Puzzle,
  Rocket,
  Shuffle,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { dataService } from '../../../services/dataService';
import { VocabStarsDailyBar } from '../VocabStarsDailyBar';
import {
  createEmptyVocabStarWalletState,
  type StudentAuditionShopState,
  type VocabArcadeNonAuditionGame,
} from '../../../utils/auditionShopCatalog';
import {
  VocabCardRecord,
  VocabGameSessionRecord,
  VocabGameType,
} from '../../../types';
import {
  VocabGameSourceMode,
  computePersonalBests,
  isDueOrWeakCard,
  mergeDemoTestArcadeCards,
  selectVocabPoolForGame,
} from '../../../utils/vocabGames';
import { LucianQuestionFeedbackButton } from '../../ui/lucian';
import { Badge } from '../../ui/badge';
import { Button } from '../../ui/button';
import { Card } from '../../ui/card';
import { SpotlightCard, type SpotlightTone } from '../../ui/magic';
const WordSearchGame = lazyWithRetry(
  () => import('./WordSearchGame').then((m) => ({ default: m.WordSearchGame })),
  'WordSearchGame',
);
const VocabMatchGame = lazyWithRetry(
  () => import('./VocabMatchGame').then((m) => ({ default: m.VocabMatchGame })),
  'VocabMatchGame',
);
const VocabGravityGame = lazyWithRetry(
  () => import('./VocabGravityGame').then((m) => ({ default: m.VocabGravityGame })),
  'VocabGravityGame',
);
const VocabAuditionGame = lazyWithRetry(
  () => import('./VocabAuditionGame').then((m) => ({ default: m.VocabAuditionGame })),
  'VocabAuditionGame',
);
const WordScrambleGame = lazyWithRetry(
  () => import('./WordScrambleGame').then((m) => ({ default: m.WordScrambleGame })),
  'WordScrambleGame',
);

const GameLoadingFallback = () => (
  <div className="bg-white border border-slate-200 rounded-2xl p-10 flex flex-col items-center justify-center gap-2.5 text-xs text-slate-600">
    <div className="w-7 h-7 rounded-full border-2 border-indigo-200 border-t-indigo-600 animate-spin" />
    <span>Đang khởi chạy trò chơi từ vựng...</span>
  </div>
);

interface VocabArcadeTabProps {
  cards: VocabCardRecord[];
  pin: string;
  studentId?: string | null;
  studentName?: string;
  isTestAccount?: boolean;
  gameSessions: VocabGameSessionRecord[];
  onSessionSaved: (session: VocabGameSessionRecord) => void;
  onReviewMissedInFlashcard: (words: string[]) => void;
  onAuditionPlayingChange?: (playing: boolean) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const GAME_META: Record<
  VocabGameType,
  {
    title: string;
    subtitle: string;
    badge: string;
    highlightTag?: string;
    spotTone: SpotlightTone;
    iconBgClass: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  word_search: {
    title: 'Word Search',
    subtitle: 'Đọc nghĩa công sở TOEIC tiếng Việt → Nhớ và truy tìm từ tiếng Anh ẩn trong bảng chữ cái.',
    badge: 'Nhớ chính tả & mặt chữ',
    spotTone: 'emerald',
    iconBgClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80',
    Icon: Grid3X3,
  },
  match: {
    title: 'Ghép thẻ (Match)',
    subtitle: 'Đua tốc độ 0.1s kéo thả hoặc nhấp ghép cặp Từ tiếng Anh ↔ Nghĩa TOEIC / Ảnh minh họa.',
    badge: 'Phản xạ siêu tốc',
    spotTone: 'indigo',
    iconBgClass: 'bg-indigo-50 text-indigo-700 border border-indigo-200/80',
    Icon: Puzzle,
  },
  gravity: {
    title: 'Thiên thạch (Gravity)',
    subtitle: 'Gõ nhanh từ tiếng Anh phá hủy thiên thạch trước khi chạm khiên. Tích hợp chế độ ép nhớ khi mất mạng!',
    badge: 'Gõ từ áp lực cao',
    spotTone: 'amber',
    iconBgClass: 'bg-amber-50 text-amber-700 border border-amber-200/80',
    Icon: Rocket,
  },
  word_scramble: {
    title: 'Xếp chữ (Word Scramble)',
    subtitle: 'Sắp xếp lại các chữ cái bị xáo trộn theo nghĩa, câu ví dụ hoặc phát âm để nhớ sâu chính tả.',
    badge: 'Luyện chính tả & phản xạ',
    highlightTag: 'Mới',
    spotTone: 'teal',
    iconBgClass: 'bg-teal-50 text-teal-700 border border-teal-200/80',
    Icon: Shuffle,
  },
  audition: {
    title: 'Audition 3D (Vocab Beat)',
    subtitle: 'Nghe nhịp nhạc sàn 3D, gõ từ tiếng Anh và bấm Space đúng vùng sáng Perfect để nhảy & đấu 1v1!',
    badge: 'Sân khấu 3D & Nhạc',
    highlightTag: '3D Beat',
    spotTone: 'rose',
    iconBgClass: 'bg-rose-50 text-rose-700 border border-rose-200/80',
    Icon: Music2,
  },
};

export const VocabArcadeTab: React.FC<VocabArcadeTabProps> = ({
  cards,
  pin,
  studentId,
  studentName,
  isTestAccount = false,
  gameSessions,
  onSessionSaved,
  onReviewMissedInFlashcard,
  onAuditionPlayingChange,
  onNotify,
}) => {
  const [activeGame, setActiveGame] = useState<VocabGameType | null>(null);

  useEffect(() => {
    if (activeGame !== 'audition') {
      onAuditionPlayingChange?.(false);
    }
  }, [activeGame, onAuditionPlayingChange]);

  useEffect(
    () => () => {
      onAuditionPlayingChange?.(false);
    },
    [onAuditionPlayingChange]
  );

  // Warm the Audition 3D chunk + character/animation files in the background while the student browses games.
  useEffect(() => {
    preloadAuditionAssets({ mode: 'idle' });
  }, []);
  const [sourceMode, setSourceMode] = useState<VocabGameSourceMode>('due_or_weak');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [starsState, setStarsState] = useState<StudentAuditionShopState>(() =>
    createEmptyVocabStarWalletState()
  );

  useEffect(() => {
    let active = true;
    void dataService
      .getStudentAuditionShopState(pin)
      .then((w) => {
        if (active) setStarsState(w);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [pin, activeGame]);

  const { cards: effectiveCards, usingDemoStarterPack } = useMemo(
    () =>
      mergeDemoTestArcadeCards(cards, {
        isTestAccount,
        pin,
        studentId,
      }),
    [cards, isTestAccount, pin, studentId]
  );

  const dueOrWeakCount = useMemo(
    () => effectiveCards.filter((c) => isDueOrWeakCard(c)).length,
    [effectiveCards]
  );

  const poolCards = useMemo(
    () => selectVocabPoolForGame(effectiveCards, sourceMode),
    [effectiveCards, sourceMode]
  );

  const personalBests = useMemo(
    () => computePersonalBests(gameSessions),
    [gameSessions]
  );

  const hasEnoughCards = poolCards.length >= 4;

  const handleCompleteGame = async (
    gameType: VocabGameType,
    result: {
      score: number;
      durationSeconds: number;
      accuracy: number;
      missedWords: string[];
    }
  ) => {
    try {
      const saved = await dataService.saveVocabGameSession({
        pin,
        gameType,
        score: result.score,
        durationSeconds: result.durationSeconds,
        accuracy: result.accuracy,
        missedWords: result.missedWords,
      });
      onSessionSaved(saved);
      if (gameType !== 'audition') {
        void dataService
          .awardVocabGameStars(
            {
              gameType: gameType as VocabArcadeNonAuditionGame,
              accuracy: result.accuracy,
              durationSeconds: result.durationSeconds,
              sourceMode,
            },
            pin
          )
          .then((res) => {
            setStarsState((prev) => ({
              ...prev,
              coinsBalance: res.coinsBalance,
              lifetimeCoinsEarned: res.lifetimeCoinsEarned,
              dailySrsEarned: res.dailySrsEarned,
              dailySrsCap: res.dailySrsCap,
              dailyGameEarned: res.dailyGameEarned,
              dailyGameCap: res.dailyGameCap,
              studyStreakDays: res.studyStreakDays,
            }));
            if (res.awarded > 0) {
              const streakNote = res.streakBonus > 0 ? ` (+${res.streakBonus} ★ chuỗi ngày!)` : '';
              onNotify?.(`+${res.awarded} ★ Sao Từ Vựng!${streakNote}`, 'success');
            } else if (res.reason === 'daily_cap') {
              onNotify?.(
                'Đã đạt trần 60 ★ Game hôm nay — ôn Flashcard SRS để nhận thêm 60 ★ nhé!',
                'info'
              );
            }
          })
          .catch(() => undefined);
      }
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể lưu điểm trò chơi.',
        'error'
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* Shared Game Setup Bar (hidden inside Audition 3D to keep lobby above the fold) */}
      {activeGame !== 'audition' ? (
      <Card className="p-4 flex flex-row flex-wrap items-center justify-between gap-3 border-[var(--atelier-rule)] bg-white shadow-[var(--atelier-shadow-panel)] rounded-2xl">
        <div className="flex flex-wrap items-center gap-2">
          {activeGame ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setActiveGame(null)}
              className="rounded-xl bg-[var(--atelier-inset)] hover:bg-[var(--atelier-rule)] text-xs font-bold text-[var(--atelier-ink)] mr-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Chọn game khác</span>
            </Button>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--atelier-ink)] mr-1">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              <span>Nguồn từ vựng:</span>
            </span>
          )}

          <div className="inline-flex flex-wrap bg-[var(--atelier-paper)] p-0.5 rounded-xl border border-[var(--atelier-rule)]">
            <button
              type="button"
              onClick={() => setSourceMode('due_or_weak')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                sourceMode === 'due_or_weak'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-[var(--atelier-muted)] hover:text-[var(--atelier-ink)]'
              }`}
            >
              Từ cần ôn / chưa thuộc ({dueOrWeakCount})
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                sourceMode === 'all'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-[var(--atelier-muted)] hover:text-[var(--atelier-ink)]'
              }`}
            >
              Tất cả từ đã học ({effectiveCards.length})
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LucianQuestionFeedbackButton
            compact
            moduleType="vocab_srs"
            containerId={activeGame ?? 'vocab-arcade'}
            containerTitle={
              activeGame ? `Vocab Arcade — ${GAME_META[activeGame].title}` : 'Vocab Arcade'
            }
            itemId={activeGame ?? 'arcade-setup'}
            itemLabel={activeGame ? GAME_META[activeGame].title : 'Trò chơi Từ vựng'}
            studentId={studentId}
            studentName={studentName}
            contextSnapshot={{
              mode: 'arcade',
              activeGame,
              sourceMode,
              poolSize: poolCards.length,
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSoundEnabled((s) => !s)}
            className={`rounded-xl text-xs font-semibold transition-colors ${
              soundEnabled
                ? 'bg-[var(--atelier-action-soft)] text-indigo-700 border-indigo-200 hover:bg-indigo-100/70'
                : 'bg-[var(--atelier-inset)] text-[var(--atelier-muted)] border-[var(--atelier-rule)] hover:bg-[var(--atelier-rule)]/60'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            <span>Phát âm khi đúng: {soundEnabled ? 'BẬT' : 'TẮT'}</span>
          </Button>
        </div>
      </Card>
      ) : null}

      {!activeGame ? (
        <VocabStarsDailyBar state={starsState} theme="light" compact />
      ) : null}

      {usingDemoStarterPack && activeGame !== 'audition' ? (
        <div className="bg-indigo-50/90 border border-indigo-200 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-900">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>
              <b>Chế độ Demo / Kiểm thử:</b> Đã tự động nạp bộ <b>12 từ vựng TOEIC mẫu</b> để mở khóa đầy đủ cả 5 trò chơi (Word Search, Xếp chữ, Ghép thẻ 6/8 cặp, Thiên thạch & Audition 3D).
            </span>
          </div>
        </div>
      ) : null}

      {/* Friendly Guard When Less Than 4 Unique Words */}
      {!hasEnoughCards ? (
        <Card className="bg-white border-amber-200 rounded-2xl p-8 text-center space-y-3 shadow-[var(--atelier-shadow-panel)]">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <BookOpen className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-[var(--atelier-ink)]">
            Cần tối thiểu 4 từ vựng để chơi chế độ này
          </h3>
          <p className="text-xs sm:text-sm text-[var(--atelier-muted)] max-w-md mx-auto">
            Hiện tại bộ từ vựng của em có <b>{poolCards.length}/4</b> từ khác nhau. Khi giáo viên bổ sung đủ tối thiểu 4 thẻ từ vựng, cả 5 trò chơi sẽ tự động mở khóa!
          </p>
        </Card>
      ) : activeGame === 'word_search' ? (
        <Suspense fallback={<GameLoadingFallback />}>
          <WordSearchGame
            poolCards={poolCards}
            allCards={effectiveCards}
            soundEnabled={soundEnabled}
            bestScore={personalBests.word_search?.bestScore ?? null}
            onCompleteSession={(res) => void handleCompleteGame('word_search', res)}
            onReviewMissedInFlashcard={onReviewMissedInFlashcard}
            onBackToArcade={() => setActiveGame(null)}
          />
        </Suspense>
      ) : activeGame === 'match' ? (
        <Suspense fallback={<GameLoadingFallback />}>
          <VocabMatchGame
            poolCards={poolCards}
            allCards={effectiveCards}
            soundEnabled={soundEnabled}
            fastestSeconds={personalBests.match?.fastestSeconds ?? null}
            bestScore={personalBests.match?.bestScore ?? null}
            onCompleteSession={(res) => void handleCompleteGame('match', res)}
            onReviewMissedInFlashcard={onReviewMissedInFlashcard}
            onBackToArcade={() => setActiveGame(null)}
          />
        </Suspense>
      ) : activeGame === 'gravity' ? (
        <Suspense fallback={<GameLoadingFallback />}>
          <VocabGravityGame
            poolCards={poolCards}
            allCards={effectiveCards}
            soundEnabled={soundEnabled}
            bestScore={personalBests.gravity?.bestScore ?? null}
            onCompleteSession={(res) => void handleCompleteGame('gravity', res)}
            onReviewMissedInFlashcard={onReviewMissedInFlashcard}
            onBackToArcade={() => setActiveGame(null)}
          />
        </Suspense>
      ) : activeGame === 'word_scramble' ? (
        <Suspense fallback={<GameLoadingFallback />}>
          <WordScrambleGame
            poolCards={poolCards}
            allCards={effectiveCards}
            soundEnabled={soundEnabled}
            bestScore={personalBests.word_scramble?.bestScore ?? null}
            onCompleteSession={(res) => void handleCompleteGame('word_scramble', res)}
            onReviewMissedInFlashcard={onReviewMissedInFlashcard}
            onBackToArcade={() => setActiveGame(null)}
          />
        </Suspense>
      ) : activeGame === 'audition' ? (
        <Suspense fallback={<GameLoadingFallback />}>
          <VocabAuditionGame
            poolCards={poolCards}
            allCards={effectiveCards}
            pin={pin}
            soundEnabled={soundEnabled}
            bestScore={personalBests.audition?.bestScore ?? null}
            studentName={studentName}
            sourceMode={sourceMode}
            onChangeSourceMode={setSourceMode}
            dueOrWeakCount={dueOrWeakCount}
            onCompleteSession={(res) => void handleCompleteGame('audition', res)}
            onAuditionSessionSaved={onSessionSaved}
            onReviewMissedInFlashcard={onReviewMissedInFlashcard}
            onPlayingStateChange={onAuditionPlayingChange}
            onBackToArcade={() => setActiveGame(null)}
          />
        </Suspense>
      ) : (
        <div className="space-y-5">
          {/* 5 Visual Game Spotlight Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(['word_search', 'word_scramble', 'match', 'gravity', 'audition'] as const).map((gameKey) => {
              const meta = GAME_META[gameKey];
              const best = personalBests[gameKey];
              const Icon = meta.Icon;

              return (
                <SpotlightCard
                  key={gameKey}
                  interactive
                  tone={meta.spotTone}
                  className="p-5 flex flex-col"
                  {...(gameKey === 'audition'
                    ? {
                        onPointerEnter: () => preloadAuditionAssets({ mode: 'eager' }),
                        onFocusCapture: () => preloadAuditionAssets({ mode: 'eager' }),
                        onTouchStart: () => preloadAuditionAssets({ mode: 'eager' }),
                      }
                    : {})}
                >
                  <div className="flex flex-col justify-between gap-4 h-full">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div
                          className={`w-11 h-11 rounded-2xl ${meta.iconBgClass} flex items-center justify-center shrink-0`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <Badge
                            variant="secondary"
                            className="bg-[var(--atelier-paper)] border border-[var(--atelier-rule)] text-[11px] font-semibold text-[var(--atelier-muted)]"
                          >
                            {meta.badge}
                          </Badge>
                          {meta.highlightTag ? (
                            <Badge
                              className={`${
                                gameKey === 'word_scramble' ? 'bg-teal-600' : 'bg-rose-600'
                              } text-white text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5`}
                            >
                              {meta.highlightTag}
                            </Badge>
                          ) : null}
                        </div>
                      </div>

                      <div>
                        <h3 className="text-lg font-bold text-[var(--atelier-ink)]" style={{ fontFamily: 'var(--atelier-font-display)' }}>
                          {meta.title}
                        </h3>
                        <p className="text-xs text-[var(--atelier-muted)] mt-1.5 leading-relaxed">
                          {meta.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3 pt-2">
                      <div className="rounded-xl border border-[var(--atelier-rule)] bg-[var(--atelier-paper)] px-3 py-2 flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                          <Award className="w-3.5 h-3.5" />
                          <span>Kỷ lục:</span>
                        </span>
                        {best ? (
                          <span className="font-extrabold text-[var(--atelier-ink)] tabular-nums">
                            {gameKey === 'match'
                              ? `${best.fastestSeconds}s • ${best.bestScore} đ`
                              : `${best.bestScore} điểm`}
                          </span>
                        ) : (
                          <span className="text-slate-400">Chưa có kỷ lục</span>
                        )}
                      </div>

                      <Button
                        type="button"
                        onClick={() => setActiveGame(gameKey)}
                        className="w-full h-10 rounded-xl bg-[var(--atelier-action)] hover:bg-[var(--atelier-action-hover)] text-white text-xs font-bold gap-1.5 transition-all"
                      >
                        <Gamepad2 className="w-4 h-4" />
                        <span>Vào chơi ngay</span>
                      </Button>
                    </div>
                  </div>
                </SpotlightCard>
              );
            })}
          </div>

          {/* Lịch sử chơi gần đây của học sinh */}
          {gameSessions.length > 0 ? (
            <Card className="bg-white border-[var(--atelier-rule)] rounded-2xl p-4 sm:p-5 space-y-3 shadow-[var(--atelier-shadow-panel)]">
              <div className="flex items-center justify-between">
                <h4 className="atelier-kicker">
                  Lịch sử chơi gần đây ({gameSessions.length} ván)
                </h4>
              </div>
              <div className="divide-y divide-[var(--atelier-rule)]">
                {gameSessions.slice(0, 5).map((gs) => {
                  const meta = GAME_META[gs.game_type];
                  return (
                    <div
                      key={gs.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[var(--atelier-ink)]">{meta.title}</span>
                        <span className="text-slate-400">•</span>
                        <span className="text-[var(--atelier-muted)]">
                          {new Date(gs.played_at).toLocaleString('vi-VN', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="font-bold text-indigo-700">{gs.score} điểm</span>
                        <span className="inline-flex items-center gap-1 text-[var(--atelier-muted)]">
                          <Clock className="w-3 h-3" />
                          {gs.duration_seconds}s
                        </span>
                        {gs.accuracy !== null ? (
                          <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                            {Math.round(gs.accuracy)}%
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : null}
        </div>
      )}
    </div>
  );
};
