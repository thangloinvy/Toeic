import { ArrowRight, CheckCircle2, Flame } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SpotlightCard } from './SpotlightCard';

export interface StudyStreakDayBar {
  label: string;
  value: number;
  active?: boolean;
}

export interface StudyStreakCardProps {
  streakDays: number;
  completedToday: number;
  totalToday: number;
  completedTasksCount: number;
  totalTasksCount: number;
  weeklyBars?: ReadonlyArray<StudyStreakDayBar>;
  onStartPractice?: () => void;
  className?: string;
}

/**
 * 21st.dev Learning Streak Tracker (#52613) adapted cleanly to Fluency Coach real student metrics.
 */
export function StudyStreakCard({
  streakDays,
  completedToday,
  totalToday,
  completedTasksCount,
  totalTasksCount,
  weeklyBars,
  onStartPractice,
  className,
}: StudyStreakCardProps) {
  const safeStreak = Math.max(0, Math.round(streakDays));
  const dailyPct =
    totalToday > 0 ? Math.min(100, Math.max(0, Math.round((completedToday / totalToday) * 100))) : 0;
  const tasksPct =
    totalTasksCount > 0
      ? Math.min(100, Math.max(0, Math.round((completedTasksCount / totalTasksCount) * 100)))
      : 0;
  const ringPct = totalToday > 0 ? dailyPct : tasksPct;

  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ringPct / 100);

  const hasWeeklyBars = Boolean(weeklyBars && weeklyBars.length > 0);
  const maxBar = hasWeeklyBars
    ? Math.max(1, ...(weeklyBars ?? []).map((b) => b.value))
    : 1;

  return (
    <SpotlightCard
      tone="indigo"
      className={cn('overflow-hidden p-0', className)}
      data-testid="study-streak-card"
    >
      {/* Top obsidian-indigo streak band */}
      <div className="bg-gradient-to-br from-[var(--fc-study-text)] via-[var(--fc-study-text)] to-[#312E81] px-4 py-3.5 text-white">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-fc-selected">
              <Flame className="size-3 text-fc-pending" aria-hidden="true" />
              <span>Nhịp học tập</span>
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-2xl font-extrabold tracking-tight tabular-nums text-white">
                {safeStreak}
              </span>
              <span className="text-xs font-semibold text-fc-selected">ngày liên tiếp</span>
            </div>
          </div>

          <div className="relative flex size-14 shrink-0 items-center justify-center">
            <svg viewBox="0 0 56 56" className="size-14 -rotate-90" aria-hidden="true">
              <circle
                cx="28"
                cy="28"
                r={radius}
                fill="none"
                stroke="rgb(255 255 255 / 0.16)"
                strokeWidth="5"
              />
              <circle
                cx="28"
                cy="28"
                r={radius}
                fill="none"
                stroke="#818CF8"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none"
              />
            </svg>
            <span className="absolute text-[11px] font-bold tabular-nums text-white">
              {ringPct}%
            </span>
          </div>
        </div>
      </div>

      {/* Bottom warm editorial porcelain telemetry */}
      <div className="bg-white px-4 py-3 space-y-2.5">
        {hasWeeklyBars && weeklyBars ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--fc-ui-muted)]">
              <span>Nhịp tuần này</span>
              <span className="tabular-nums text-[var(--fc-ui-text)]">
                {completedToday}/{Math.max(completedToday, totalToday)} mục hôm nay
              </span>
            </div>
            <div className="grid grid-cols-7 items-end gap-1.5 h-10 pt-1">
              {weeklyBars.slice(-7).map((bar, idx) => {
                const heightPct =
                  bar.value > 0 ? Math.max(18, Math.round((bar.value / maxBar) * 100)) : 12;
                return (
                  <div key={`${bar.label}-${idx}`} className="flex flex-col items-center gap-1">
                    <div
                      className={cn(
                        'w-full rounded-sm transition-all duration-300 motion-reduce:transition-none',
                        bar.active
                          ? 'bg-fc-primary'
                          : bar.value > 0
                            ? 'bg-fc-selected-border'
                            : 'bg-[var(--fc-ui-workspace)]'
                      )}
                      style={{ height: `${Math.round((heightPct / 100) * 26)}px` }}
                    />
                    <span className="text-[9px] font-bold text-[var(--fc-ui-muted)]">
                      {bar.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] px-2.5 py-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                Ôn hôm nay
              </div>
              <div className="mt-0.5 font-extrabold text-[var(--fc-ui-text)] tabular-nums">
                {completedToday}/{Math.max(completedToday, totalToday)} mục
              </div>
            </div>
            <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] px-2.5 py-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                Bài đã xong
              </div>
              <div className="mt-0.5 inline-flex items-center gap-1 font-extrabold text-[var(--fc-ui-text)] tabular-nums">
                <CheckCircle2 className="size-3.5 text-fc-success shrink-0" aria-hidden="true" />
                <span>
                  {completedTasksCount}/{totalTasksCount}
                </span>
              </div>
            </div>
          </div>
        )}

        {onStartPractice ? (
          <button
            type="button"
            onClick={onStartPractice}
            className="w-full inline-flex items-center justify-between rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] hover:bg-[var(--fc-ui-workspace)] px-3 py-2 text-xs font-bold text-[var(--fc-ui-text)] transition-colors"
          >
            <span>
              {totalToday > completedToday ? 'Tiếp tục phiên ôn hôm nay' : 'Luyện thêm từ vựng'}
            </span>
            <ArrowRight className="size-3.5 text-fc-primary shrink-0" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </SpotlightCard>
  );
}
