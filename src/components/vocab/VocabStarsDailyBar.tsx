import React from 'react';
import { Flame, Sparkles, Star } from 'lucide-react';
import {
  DAILY_GAME_STAR_CAP,
  DAILY_SRS_STAR_CAP,
  VOCAB_STAR_LABEL,
  type StudentAuditionShopState,
} from '../../utils/auditionShopCatalog';

interface VocabStarsDailyBarProps {
  state: StudentAuditionShopState;
  theme?: 'light' | 'dark';
  compact?: boolean;
  showRecallHint?: boolean;
}

export const VocabStarsDailyBar: React.FC<VocabStarsDailyBarProps> = ({
  state,
  theme = 'light',
  compact = false,
  showRecallHint = false,
}) => {
  const srsCap = state.dailySrsCap || DAILY_SRS_STAR_CAP;
  const gameCap = state.dailyGameCap || DAILY_GAME_STAR_CAP;
  const srsPct = Math.min(100, Math.round((state.dailySrsEarned / Math.max(1, srsCap)) * 100));
  const gamePct = Math.min(100, Math.round((state.dailyGameEarned / Math.max(1, gameCap)) * 100));

  const isDark = theme === 'dark';

  return (
    <div
      data-vocab-stars-daily-bar="true"
      className={`rounded-2xl border ${compact ? 'px-3 py-2' : 'px-3.5 py-2.5'} space-y-2 ${
        isDark
          ? 'bg-[#0F1429] border-white/[0.08] text-white'
          : 'bg-fc-pending-bg/70 border-fc-pending/80 text-fc-text'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-black tabular-nums border ${
              isDark
                ? 'audition-num bg-[#FFD166]/14 border-[#FFD166]/40 text-[#FFD166]'
                : 'bg-fc-pending/25 border-fc-pending/30 text-fc-pending'
            }`}
          >
            <Star
              className={`w-3.5 h-3.5 ${
                isDark ? 'fill-[#FFD166] text-[#FFD166]' : 'fill-amber-400 text-fc-pending'
              }`}
            />
            <span>{state.coinsBalance.toLocaleString('vi-VN')} ★</span>
          </span>
          <span
            className={`text-[11px] font-bold ${
              isDark ? 'text-fc-selected-border' : 'text-fc-pending/80'
            }`}
          >
            {VOCAB_STAR_LABEL} hôm nay
          </span>
        </div>

        {state.studyStreakDays > 0 ? (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-extrabold border ${
              isDark
                ? 'audition-num bg-[#FFD166]/12 border-[#FFD166]/35 text-[#FFE5A3]'
                : 'bg-fc-pending-bg border-fc-pending/30 text-fc-pending'
            }`}
          >
            <Flame className={`w-3 h-3 ${isDark ? 'text-[#FFD166]' : 'text-fc-pending'}`} />
            <span>Chuỗi {state.studyStreakDays} ngày</span>
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
        <div className="space-y-1">
          <div className={`flex items-center justify-between font-bold ${isDark ? 'audition-num' : 'tabular-nums'}`}>
            <span className={isDark ? 'text-[#30E6FF]' : 'text-fc-pressed'}>
              Flashcard SRS
            </span>
            <span className={isDark ? 'text-fc-disabled' : 'text-fc-text'}>
              {state.dailySrsEarned}/{srsCap} ★
            </span>
          </div>
          <div
            className={`h-1.5 w-full rounded-full overflow-hidden ${
              isDark ? 'bg-white/10' : 'bg-fc-pending-bg/70'
            }`}
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isDark
                  ? 'bg-gradient-to-r from-[#7357FF] to-[#30E6FF]'
                  : 'bg-gradient-to-r from-indigo-500 to-cyan-400'
              }`}
              style={{ width: `${srsPct}%` }}
            />
          </div>
        </div>

        <div className="space-y-1">
          <div className={`flex items-center justify-between font-bold ${isDark ? 'audition-num' : 'tabular-nums'}`}>
            <span className={isDark ? 'text-[#FF6B9D]' : 'text-fc-error'}>
              Game Từ Vựng
            </span>
            <span className={isDark ? 'text-fc-disabled' : 'text-fc-text'}>
              {state.dailyGameEarned}/{gameCap} ★
            </span>
          </div>
          <div
            className={`h-1.5 w-full rounded-full overflow-hidden ${
              isDark ? 'bg-white/10' : 'bg-fc-pending-bg/70'
            }`}
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isDark
                  ? 'bg-gradient-to-r from-[#FFD166] to-[#FF6B9D]'
                  : 'bg-gradient-to-r from-amber-400 to-pink-500'
              }`}
              style={{ width: `${gamePct}%` }}
            />
          </div>
        </div>
      </div>

      {showRecallHint ? (
        <div
          className={`flex items-center gap-1.5 text-[10.5px] font-semibold pt-0.5 ${
            isDark ? 'text-fc-selected-border' : 'text-fc-muted'
          }`}
        >
          <Sparkles className={`w-3 h-3 shrink-0 ${isDark ? 'text-[#FFD166]' : 'text-fc-pending'}`} />
          <span>
            Mẹo Audition: <b>Nhìn chữ ×0.45</b> · <b>Gợi ý dấu ? ×1.0</b> ·{' '}
            <b className={isDark ? 'text-[#FFD166]' : 'text-fc-pending'}>
              Ẩn chữ tự nhớ ×1.5 ★
            </b>
          </span>
        </div>
      ) : null}
    </div>
  );
};
