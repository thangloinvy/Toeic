import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  ChevronDown,
  ChevronRight,
  MessageSquareHeart,
  TrendingUp,
} from 'lucide-react';
import type { LucianBentoMiniBar, LucianTimelineItem } from '../ui/lucian';
import {
  StudentGoalProgressCard,
  type StudentGoalTrackItem,
} from './StudentGoalProgressCard';

interface StudentCockpitSidebarProps {
  goalTracks: readonly StudentGoalTrackItem[];
  completedTasksCount: number;
  totalTasksCount: number;
  cumulativeAccuracyPct: number | null;
  recentBars: readonly LucianBentoMiniBar[];
  speedBars?: readonly LucianBentoMiniBar[];
  feedbackItems: readonly LucianTimelineItem<'all' | 'redo' | 'exam' | 'writing' | 'speaking'>[];
  collapsedAutoGradedItems?: readonly LucianTimelineItem<'all' | 'redo' | 'exam' | 'writing' | 'speaking'>[];
  unreadFeedbackCount?: number;
  onOpenInsights: () => void;
}

const GHOST_BAR_HEIGHTS = [34, 48, 42, 62, 74];

export const StudentCockpitSidebar: React.FC<StudentCockpitSidebarProps> = ({
  goalTracks,
  completedTasksCount,
  totalTasksCount,
  cumulativeAccuracyPct,
  recentBars,
  speedBars = [],
  feedbackItems,
  collapsedAutoGradedItems = [],
  unreadFeedbackCount = 0,
  onOpenInsights,
}) => {
  const [showAllFeedback, setShowAllFeedback] = useState(false);
  const [showCollapsedAuto, setShowCollapsedAuto] = useState(false);
  const [chartMode, setChartMode] = useState<'score' | 'wpm'>('score');

  const visibleFeedback = showAllFeedback
    ? feedbackItems.slice(0, 8)
    : feedbackItems.slice(0, 3);

  const hasSpeedData = speedBars.length > 0;
  const activeBars = chartMode === 'wpm' && hasSpeedData ? speedBars : recentBars;

  // Motivational trend summary comparing rightmost (latest) bar vs previous average
  const trendNote = (() => {
    if (chartMode === 'wpm' || activeBars.length < 1) return null;
    const latest = activeBars[activeBars.length - 1];
    if (activeBars.length === 1) {
      return `Bài gần nhất đạt ${latest.display} · Khởi đầu rất tốt!`;
    }
    const prevBars = activeBars.slice(0, -1);
    const prevAvg =
      prevBars.reduce((acc, b) => acc + b.value, 0) / Math.max(1, prevBars.length);
    const diff = Math.round(latest.value - prevAvg);
    if (diff >= 10) {
      return `↗ Bài gần nhất đạt ${latest.display} · Tăng mạnh (+${diff}%) so với các bài trước!`;
    }
    if (diff > 0) {
      return `↗ Bài gần nhất đạt ${latest.display} · Tiến bộ +${diff}% so với trung bình trước đó!`;
    }
    if (diff === 0) {
      return `→ Bài gần nhất đạt ${latest.display} · Duy trì phong độ ổn định!`;
    }
    return `Bài gần nhất đạt ${latest.display} · Rèn thêm câu yếu để bật lên mốc mới!`;
  })();

  return (
    <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-5 min-w-0">
      {/* Card 1: Dark Ink Contrast Goal Card (Verified Baseline/Current vs Task Completion) */}
      <StudentGoalProgressCard
        goalTracks={goalTracks}
        completedTasksCount={completedTasksCount}
        totalTasksCount={totalTasksCount}
        cumulativeAccuracyPct={cumulativeAccuracyPct}
        onOpenInsights={onOpenInsights}
      />

      {/* Card 2: Recent Exercise Performance Mini Chart (Chronological Oldest Left -> Newest Right) */}
      <div
        data-testid="student-performance-chart"
        className="bg-white rounded-[22px] p-5 shadow-[0_2px_10px_-3px_rgba(22,21,27,0.06)] ring-1 ring-[var(--ux-line)] space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--ux-ink)]">
            <BarChart3 className="w-4 h-4 text-[var(--ux-accent)]" aria-hidden="true" />
            <span>PHONG ĐỘ LÀM BÀI GẦN ĐÂY</span>
          </div>
          {activeBars.length > 0 ? (
            <span className="text-[11px] font-semibold text-[var(--ux-ink-2)] tabular-nums">
              {activeBars.length} bài (Cũ → Mới nhất)
            </span>
          ) : null}
        </div>

        {trendNote ? (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50/80 border border-emerald-200/80 text-[11px] font-bold text-emerald-900">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>{trendNote}</span>
          </div>
        ) : null}

        {hasSpeedData ? (
          <div className="inline-flex items-center p-0.5 rounded-xl bg-[var(--ux-surface-2)] border border-[var(--ux-line)] text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setChartMode('score')}
              className={`px-2.5 py-1 rounded-lg transition-colors ${
                chartMode === 'score'
                  ? 'bg-white text-[var(--ux-ink)] shadow-2xs'
                  : 'text-[var(--ux-ink-2)] hover:text-[var(--ux-ink)]'
              }`}
            >
              Điểm bài tập (%)
            </button>
            <button
              type="button"
              onClick={() => setChartMode('wpm')}
              className={`px-2.5 py-1 rounded-lg transition-colors ${
                chartMode === 'wpm'
                  ? 'bg-white text-[var(--ux-ink)] shadow-2xs'
                  : 'text-[var(--ux-ink-2)] hover:text-[var(--ux-ink)]'
              }`}
            >
              Tốc độ đọc (WPM)
            </button>
          </div>
        ) : null}

        {activeBars.length > 0 ? (
          <div className="grid grid-cols-5 sm:grid-cols-6 gap-2.5 items-end h-32 pt-3">
            {activeBars.slice(-6).map((bar, idx, arr) => {
              const isLatest = bar.isLatest ?? idx === arr.length - 1;
              const ratio =
                bar.max > 0
                  ? Math.max(14, Math.min(100, Math.round((bar.value / bar.max) * 100)))
                  : 20;
              const tooltipText = bar.tooltip || `${bar.label}: ${bar.display}`;

              const barFill =
                chartMode === 'wpm'
                  ? isLatest
                    ? 'linear-gradient(180deg, #6A57F2, #4F46E5)'
                    : 'rgba(106,87,242,0.45)'
                  : bar.value >= 80
                    ? 'linear-gradient(180deg, #119C72, #34D399)'
                    : bar.value >= 50
                      ? 'linear-gradient(180deg, #6A57F2, #818CF8)'
                      : 'linear-gradient(180deg, #F59E0B, #FBBF24)';

              return (
                <div
                  key={`${bar.label}-${idx}`}
                  title={tooltipText}
                  tabIndex={0}
                  className="group relative flex flex-col items-center justify-end h-full gap-1 cursor-pointer focus:outline-none"
                >
                  <div className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus:opacity-100 transition-opacity absolute -top-10 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap px-2.5 py-1 rounded-lg bg-[#16151B] text-[#F4F0E8] text-[10px] font-semibold shadow-md">
                    {tooltipText}
                  </div>
                  {isLatest ? (
                    <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 text-[9px] font-extrabold leading-none">
                      Mới nhất
                    </span>
                  ) : null}
                  <span
                    className={`text-[11px] font-extrabold tabular-nums ${
                      isLatest ? 'text-violet-700' : 'text-[var(--ux-ink)]'
                    }`}
                  >
                    {bar.display}
                  </span>
                  <div
                    className={`w-full flex-1 flex items-end rounded-lg overflow-hidden p-0.5 ${
                      isLatest
                        ? 'bg-violet-50 ring-2 ring-violet-400/70'
                        : 'bg-[var(--ux-surface-2)]'
                    }`}
                  >
                    <div
                      className="w-full rounded-md transition-all duration-500"
                      style={{
                        height: `${ratio}%`,
                        background: barFill,
                      }}
                    />
                  </div>
                  <span
                    className={`text-[10px] truncate max-w-full ${
                      isLatest
                        ? 'font-extrabold text-violet-800'
                        : 'font-semibold text-[var(--ux-ink-2)]'
                    }`}
                  >
                    {bar.label}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative h-24 px-2 pt-4 pb-1 flex items-end justify-between gap-2.5 rounded-xl bg-[var(--ux-surface-2)]/70 border border-dashed border-[var(--ux-line)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-3 top-6 border-t border-dashed border-[var(--ux-accent)]/40 flex justify-end"
              >
                <span className="text-[10px] font-bold text-[var(--ux-accent)] -mt-3.5 bg-[#F8F6F2] px-1.5 rounded">
                  Mục tiêu
                </span>
              </div>
              {GHOST_BAR_HEIGHTS.map((h, i) => (
                <div
                  key={i}
                  className="flex-1 rounded-t-md bg-slate-300/45"
                  style={{ height: `${h}%` }}
                />
              ))}
            </div>
            <p className="text-xs text-[var(--ux-ink-2)] leading-relaxed">
              Hoàn thành bài tập đầu tiên để mở khóa biểu đồ phong độ làm bài của em.
            </p>
          </div>
        )}
      </div>

      {/* Card 3: Upgraded Teacher Feedback Feed */}
      <div
        data-testid="student-sidebar-feedback-box"
        className="bg-white rounded-[22px] p-5 shadow-[0_2px_10px_-3px_rgba(22,21,27,0.06)] ring-1 ring-[var(--ux-line)] space-y-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--ux-ink)]">
            <MessageSquareHeart className="w-4 h-4 text-rose-500" aria-hidden="true" />
            <span>Phản hồi mới từ Thầy/Cô</span>
          </div>
          {unreadFeedbackCount > 0 ? (
            <span className="px-2 py-0.5 rounded-full bg-violet-600 text-[11px] font-extrabold text-white tabular-nums">
              {unreadFeedbackCount} mới
            </span>
          ) : feedbackItems.length > 0 ? (
            <span className="px-2 py-0.5 rounded-full bg-[var(--ux-surface-2)] text-[11px] font-bold text-[var(--ux-ink-2)] tabular-nums">
              {feedbackItems.length}
            </span>
          ) : null}
        </div>

        {visibleFeedback.length === 0 && collapsedAutoGradedItems.length === 0 ? (
          <p className="text-xs text-[var(--ux-ink-2)] leading-relaxed">
            Chưa có nhận xét mới từ thầy/cô — kết quả chấm và góp ý sửa bài sẽ hiện gọn tại đây.
          </p>
        ) : (
          <div className="space-y-2.5">
            {visibleFeedback.map((item) => (
              <div
                key={item.id}
                className={`p-3 rounded-xl border space-y-1.5 ${
                  item.isNew
                    ? 'bg-violet-50/75 border-violet-300'
                    : 'bg-[var(--ux-surface-2)]/70 border-[var(--ux-line)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[var(--ux-ink)] truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] font-semibold text-[var(--ux-ink-2)]">
                      {item.subtitle} · {item.timestamp}
                    </div>
                  </div>
                  {item.badge ? (
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${
                        item.badgeClass ?? 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </div>
                {item.note ? (
                  <p className="text-xs text-[var(--ux-ink)] line-clamp-2 leading-relaxed font-medium">
                    “{item.note}”
                  </p>
                ) : null}
                {item.actionLabel && item.onAction ? (
                  <button
                    type="button"
                    onClick={item.onAction}
                    className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[var(--ux-accent)] hover:underline"
                  >
                    <span>{item.actionLabel}</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ))}

            {feedbackItems.length > 3 ? (
              <button
                type="button"
                onClick={() => setShowAllFeedback((v) => !v)}
                className="text-xs font-bold text-[var(--ux-ink-2)] hover:text-[var(--ux-accent)] transition-colors"
              >
                {showAllFeedback
                  ? 'Thu gọn bớt'
                  : `Xem thêm ${feedbackItems.length - 3} nhận xét cũ hơn →`}
              </button>
            ) : null}

            {collapsedAutoGradedItems.length > 0 ? (
              <div className="pt-2 border-t border-[var(--ux-line)] space-y-2">
                <button
                  type="button"
                  data-testid="collapsed-autograded-toggle"
                  onClick={() => setShowCollapsedAuto((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-[var(--ux-accent)] transition-colors"
                >
                  {showCollapsedAuto ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  <span>
                    Xem kết quả {collapsedAutoGradedItems.length} bài đã chấm điểm khác
                  </span>
                </button>

                {showCollapsedAuto ? (
                  <div className="space-y-1.5">
                    {collapsedAutoGradedItems.map((item) => (
                      <div
                        key={item.id}
                        className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 truncate">
                            {item.title}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {item.subtitle} · {item.timestamp}
                          </div>
                        </div>
                        {item.onAction ? (
                          <button
                            type="button"
                            onClick={item.onAction}
                            className="text-[11px] font-bold text-indigo-700 hover:underline shrink-0"
                          >
                            Xem lại
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </aside>
  );
};
