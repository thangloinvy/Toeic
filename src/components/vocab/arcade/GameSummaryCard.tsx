import React from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Layers,
  RotateCcw,
  Target,
  Trophy,
  Volume2,
} from 'lucide-react';
import { VocabCardRecord } from '../../../types';
import { speakEnglishWord } from '../../../utils/vocabStudy';

interface GameSummaryCardProps {
  gameTitle: string;
  score: number;
  durationLabel: string;
  accuracy: number;
  isNewPersonalBest?: boolean;
  isPreviewMode?: boolean;
  missedWords: string[];
  allCards: VocabCardRecord[];
  onPlayAgain: () => void;
  onReviewMissedInFlashcard?: (words: string[]) => void;
  onBackToArcade: () => void;
}

export const GameSummaryCard: React.FC<GameSummaryCardProps> = ({
  gameTitle,
  score,
  durationLabel,
  accuracy,
  isNewPersonalBest = false,
  isPreviewMode = false,
  missedWords,
  allCards,
  onPlayAgain,
  onReviewMissedInFlashcard,
  onBackToArcade,
}) => {
  const uniqueMissed = Array.from(
    new Set(missedWords.map((w) => w.trim()).filter(Boolean))
  );

  const missedCardEntries = uniqueMissed.map((word) => {
    const matched = allCards.find(
      (c) => c.word.trim().toLowerCase() === word.toLowerCase()
    );
    return { word: matched?.word ?? word, card: matched };
  });

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-6">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-indigo-100 text-indigo-600 mx-auto">
          <Trophy className="w-7 h-7" />
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <h2 className="text-xl font-extrabold text-slate-900">
            Hoàn thành: {gameTitle}
          </h2>
          {isNewPersonalBest ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-xs font-bold text-amber-900">
              <Award className="w-3.5 h-3.5 text-amber-600" />
              <span>Kỷ lục cá nhân mới!</span>
            </span>
          ) : null}
        </div>

        {isPreviewMode ? (
          <p className="text-xs font-semibold text-amber-700">
            Chế độ Xem thử của Giáo viên — Kết quả ván chơi này không lưu vào CSDL học sinh.
          </p>
        ) : (
          <p className="text-xs text-slate-500">
            Kết quả và danh sách từ cần chú ý đã được đồng bộ tự động về giáo viên.
          </p>
        )}
      </div>

      {/* 3 KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 text-center">
          <div className="text-xs font-semibold text-indigo-700">Điểm số</div>
          <div className="text-2xl font-extrabold text-indigo-950 mt-1 tabular-nums">
            {score}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-sky-50/70 border border-sky-200 text-center">
          <div className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700">
            <Clock className="w-3.5 h-3.5" />
            <span>Thời gian hoàn thành</span>
          </div>
          <div className="text-2xl font-extrabold text-sky-950 mt-1 tabular-nums">
            {durationLabel}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-center">
          <div className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
            <Target className="w-3.5 h-3.5" />
            <span>Độ chính xác</span>
          </div>
          <div className="text-2xl font-extrabold text-emerald-950 mt-1 tabular-nums">
            {Math.round(accuracy)}%
          </div>
        </div>
      </div>

      {/* Danh sách từ sai / cần chú ý */}
      {missedCardEntries.length > 0 ? (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wide text-rose-700 inline-flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" />
              <span>Các từ vừa sai / cần chú ý ({missedCardEntries.length} từ)</span>
            </h3>
          </div>

          <div className="divide-y divide-rose-100 border border-rose-200 bg-rose-50/40 rounded-xl overflow-hidden">
            {missedCardEntries.map(({ word, card }) => (
              <div
                key={word}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-slate-900">{word}</span>
                    {card?.part_of_speech ? (
                      <span className="px-1.5 py-0.5 text-[11px] font-semibold bg-white border border-slate-200 text-slate-600 rounded">
                        {card.part_of_speech}
                      </span>
                    ) : null}
                  </div>
                  {card?.toeic_meaning ? (
                    <div className="text-xs font-medium text-emerald-900">
                      Nghĩa TOEIC: <b>{card.toeic_meaning}</b>
                    </div>
                  ) : null}
                  {card?.common_trap_meaning ? (
                    <div className="text-[11px] text-rose-700">
                      Tránh nhầm với: {card.common_trap_meaning}
                    </div>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => speakEnglishWord(word, 0.92)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-white border border-indigo-200 rounded-full hover:bg-indigo-50"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Nghe</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-emerald-900">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Xuất sắc! Bạn không mắc lỗi từ nào trong ván này.</span>
        </div>
      )}

      {/* Nút hành động */}
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={onPlayAgain}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Chơi lại</span>
        </button>

        {missedCardEntries.length > 0 && onReviewMissedInFlashcard ? (
          <button
            type="button"
            onClick={() =>
              onReviewMissedInFlashcard(missedCardEntries.map((item) => item.word))
            }
            className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold text-amber-950 bg-amber-100 border border-amber-300 rounded-xl hover:bg-amber-200"
          >
            <Layers className="w-4 h-4" />
            <span>Ôn ngay {missedCardEntries.length} từ vừa sai bằng Flashcard</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={onBackToArcade}
          className="px-4 py-2.5 text-sm font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-xl hover:bg-slate-200"
        >
          Đổi trò chơi khác
        </button>
      </div>
    </div>
  );
};
