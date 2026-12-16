import React, { Suspense, useMemo, useState } from 'react';
import { lazyWithRetry } from '../../../utils/lazyWithRetry';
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
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { dataService } from '../../../services/dataService';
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
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const GAME_META: Record<
  VocabGameType,
  {
    title: string;
    subtitle: string;
    badge: string;
    accentClass: string;
    iconBgClass: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  word_search: {
    title: 'Word Search',
    subtitle: 'Đọc nghĩa công sở TOEIC tiếng Việt → Nhớ và truy tìm từ tiếng Anh ẩn trong bảng chữ cái.',
    badge: 'Nhớ chính tả & mặt chữ',
    accentClass: 'hover:border-emerald-300',
    iconBgClass: 'bg-emerald-100 text-emerald-700',
    Icon: Grid3X3,
  },
  match: {
    title: 'Ghép thẻ (Match)',
    subtitle: 'Đua tốc độ 0.1s kéo thả hoặc nhấp ghép cặp Từ tiếng Anh ↔ Nghĩa TOEIC / Ảnh minh họa.',
    badge: 'Phản xạ siêu tốc',
    accentClass: 'hover:border-indigo-300',
    iconBgClass: 'bg-indigo-100 text-indigo-700',
    Icon: Puzzle,
  },
  gravity: {
    title: 'Thiên thạch (Gravity)',
    subtitle: 'Gõ nhanh từ tiếng Anh phá hủy thiên thạch trước khi chạm khiên. Tích hợp chế độ ép nhớ khi mất mạng!',
    badge: 'Gõ từ áp lực cao',
    accentClass: 'hover:border-amber-300',
    iconBgClass: 'bg-amber-100 text-amber-700',
    Icon: Rocket,
  },
  audition: {
    title: 'Audition 3D (Vocab Beat)',
    subtitle: 'Nghe nhịp nhạc sàn 3D, gõ từ tiếng Anh và bấm Space đúng vùng sáng Perfect để nhảy & đấu 1v1!',
    badge: 'Sân khấu 3D & Nhạc',
    accentClass: 'hover:border-pink-300',
    iconBgClass: 'bg-pink-100 text-pink-700',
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
  onNotify,
}) => {
  const [activeGame, setActiveGame] = useState<VocabGameType | null>(null);
  const [sourceMode, setSourceMode] = useState<VocabGameSourceMode>('due_or_weak');
  const [soundEnabled, setSoundEnabled] = useState(true);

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
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể lưu điểm trò chơi.',
        'error'
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* Shared Game Setup Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          {activeGame ? (
            <button
              type="button"
              onClick={() => setActiveGame(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 mr-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Chọn game khác</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 mr-1">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              <span>Nguồn từ vựng:</span>
            </span>
          )}

          <div className="inline-flex flex-wrap bg-slate-100 p-0.5 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setSourceMode('due_or_weak')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                sourceMode === 'due_or_weak'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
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
                  : 'text-slate-600 hover:text-slate-900'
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
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
              soundEnabled
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            <span>Phát âm khi đúng: {soundEnabled ? 'BẬT' : 'TẮT'}</span>
          </button>
        </div>
      </div>

      {usingDemoStarterPack ? (
        <div className="bg-indigo-50/90 border border-indigo-200 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-900">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>
              <b>Chế độ Demo / Kiểm thử:</b> Đã tự động nạp bộ <b>12 từ vựng TOEIC mẫu</b> để mở khóa đầy đủ cả 4 trò chơi (Word Search, Ghép thẻ 6/8 cặp, Thiên thạch & Audition 3D).
            </span>
          </div>
        </div>
      ) : null}

      {/* Friendly Guard When Less Than 4 Unique Words */}
      {!hasEnoughCards ? (
        <div className="bg-white border border-amber-200 rounded-2xl p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <BookOpen className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900">
            Cần tối thiểu 4 từ vựng để chơi chế độ này
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
            Hiện tại bộ từ vựng của em có <b>{poolCards.length}/4</b> từ khác nhau. Khi giáo viên bổ sung đủ tối thiểu 4 thẻ từ vựng, cả 4 trò chơi sẽ tự động mở khóa!
          </p>
        </div>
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
      ) : activeGame === 'audition' ? (
        <Suspense fallback={<GameLoadingFallback />}>
          <VocabAuditionGame
            poolCards={poolCards}
            allCards={effectiveCards}
            soundEnabled={soundEnabled}
            bestScore={personalBests.audition?.bestScore ?? null}
            studentName={studentName}
            onCompleteSession={(res) => void handleCompleteGame('audition', res)}
            onReviewMissedInFlashcard={onReviewMissedInFlashcard}
            onBackToArcade={() => setActiveGame(null)}
          />
        </Suspense>
      ) : (
        <div className="space-y-5">
          {/* 4 Visual Game Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {(['word_search', 'match', 'gravity', 'audition'] as const).map((gameKey) => {
              const meta = GAME_META[gameKey];
              const best = personalBests[gameKey];
              const Icon = meta.Icon;

              return (
                <div
                  key={gameKey}
                  className={`bg-white border-2 border-slate-200 ${meta.accentClass} rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-xs transition-all`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className={`w-11 h-11 rounded-2xl ${meta.iconBgClass} flex items-center justify-center shrink-0`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-[11px] font-semibold text-slate-600">
                        {meta.badge}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-extrabold text-slate-900">
                        {meta.title}
                      </h3>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        {meta.subtitle}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <Award className="w-3.5 h-3.5" />
                        <span>Kỷ lục cá nhân:</span>
                      </span>
                      {best ? (
                        <span className="font-extrabold text-slate-900 tabular-nums">
                          {gameKey === 'match'
                            ? `${best.fastestSeconds}s • ${best.bestScore} đ`
                            : `${best.bestScore} điểm`}
                        </span>
                      ) : (
                        <span className="text-slate-400">Chưa có kỷ lục</span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveGame(gameKey)}
                      className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Gamepad2 className="w-4 h-4" />
                      <span>Vào chơi ngay</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Lịch sử chơi gần đây của học sinh */}
          {gameSessions.length > 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Lịch sử chơi gần đây ({gameSessions.length} ván)
                </h4>
              </div>
              <div className="divide-y divide-slate-100">
                {gameSessions.slice(0, 5).map((gs) => {
                  const meta = GAME_META[gs.game_type];
                  return (
                    <div
                      key={gs.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{meta.title}</span>
                        <span className="text-slate-400">•</span>
                        <span className="text-slate-500">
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
                        <span className="inline-flex items-center gap-1 text-slate-600">
                          <Clock className="w-3 h-3" />
                          {gs.duration_seconds}s
                        </span>
                        {gs.accuracy !== null ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                            {Math.round(gs.accuracy)}%
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};
