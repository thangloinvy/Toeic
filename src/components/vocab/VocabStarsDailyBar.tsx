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
          ? 'bg-slate-900/75 border-amber-300/25 text-white'
          : 'bg-amber-50/70 border-amber-200/80 text-slate-900'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-black tabular-nums border ${
              isDark
                ? 'bg-amber-400/20 border-amber-300/45 text-amber-200'
                : 'bg-amber-400/25 border-amber-300 text-amber-900'
            }`}
          >
            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
            <span>{state.coinsBalance.toLocaleString('vi-VN')} ★</span>
          </span>
          <span
            className={`text-[11px] font-bold ${
              isDark ? 'text-slate-300' : 'text-amber-900/80'
            }`}
          >
            {VOCAB_STAR_LABEL} hôm nay
          </span>
        </div>

        {state.studyStreakDays > 0 ? (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-extrabold border ${
              isDark
                ? 'bg-orange-500/20 border-orange-300/40 text-orange-200'
                : 'bg-orange-100 border-orange-200 text-orange-800'
            }`}
          >
            <Flame className="w-3 h-3 text-orange-400" />
            <span>Chuỗi {state.studyStreakDays} ngày</span>
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
        <div className="space-y-1">
          <div className="flex items-center justify-between font-bold tabular-nums">
            <span className={isDark ? 'text-cyan-200' : 'text-indigo-800'}>
              Flashcard SRS
            </span>
            <span className={isDark ? 'text-slate-200' : 'text-slate-700'}>
              {state.dailySrsEarned}/{srsCap} ★
            </span>
          </div>
          <div
            className={`h-1.5 w-full rounded-full overflow-hidden ${
              isDark ? 'bg-white/10' : 'bg-amber-200/70'
            }`}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-300"
              style={{ width: `${srsPct}%` }}
            />
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between font-bold tabular-nums">
            <span className={isDark ? 'text-pink-200' : 'text-rose-800'}>
              Game Từ Vựng
            </span>
            <span className={isDark ? 'text-slate-200' : 'text-slate-700'}>
              {state.dailyGameEarned}/{gameCap} ★
            </span>
          </div>
          <div
            className={`h-1.5 w-full rounded-full overflow-hidden ${
              isDark ? 'bg-white/10' : 'bg-amber-200/70'
            }`}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-pink-500 transition-all duration-300"
              style={{ width: `${gamePct}%` }}
            />
          </div>
        </div>
      </div>

      {showRecallHint ? (
        <div
          className={`flex items-center gap-1.5 text-[10.5px] font-semibold pt-0.5 ${
            isDark ? 'text-cyan-200/90' : 'text-slate-600'
          }`}
        >
          <Sparkles className="w-3 h-3 shrink-0 text-amber-300" />
          <span>
            Mẹo Audition: <b>Nhìn chữ ×0.45</b> · <b>Gợi ý dấu ? ×1.0</b> ·{' '}
            <b className={isDark ? 'text-amber-300' : 'text-amber-700'}>
              Ẩn chữ tự nhớ ×1.5 ★
            </b>
          </span>
        </div>
      ) : null}
    </div>
  );
};
