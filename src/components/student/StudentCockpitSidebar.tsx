import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  ChevronDown,
  ChevronRight,
  MessageSquareText,
  Target,
  TrendingUp,
} from 'lucide-react';
import type { LucianBentoMiniBar, LucianTimelineItem } from '../ui/lucian';

interface StudentCockpitSidebarProps {
  recentBars: readonly LucianBentoMiniBar[];
  speedBars?: readonly LucianBentoMiniBar[];
  feedbackItems: readonly LucianTimelineItem<'all' | 'redo' | 'exam' | 'writing' | 'speaking'>[];
  collapsedAutoGradedItems?: readonly LucianTimelineItem<'all' | 'redo' | 'exam' | 'writing' | 'speaking'>[];
  unreadFeedbackCount?: number;
}

export const StudentCockpitSidebar: React.FC<StudentCockpitSidebarProps> = ({
  recentBars,
  speedBars = [],
  feedbackItems,
  collapsedAutoGradedItems = [],
  unreadFeedbackCount = 0,
}) => {
  const [showAllFeedback, setShowAllFeedback] = useState(false);
  const [showCollapsedAuto, setShowCollapsedAuto] = useState(false);
  const [chartMode, setChartMode] = useState<'score' | 'wpm'>('score');

  const visibleFeedback = showAllFeedback
    ? feedbackItems.slice(0, 8)
    : feedbackItems.slice(0, 3);

  const hasSpeedData = speedBars.length > 0;
  const activeBars = chartMode === 'wpm' && hasSpeedData ? speedBars : recentBars;

  // Honest, emotionally calibrated trend summary matching latest score
  const trendSummary: {
    text: string;
    tone: 'positive' | 'focus' | 'neutral';
  } | null = (() => {
    if (chartMode === 'wpm' || activeBars.length < 1) return null;
    const latest = activeBars[activeBars.length - 1];
    if (activeBars.length === 1) {
      if (latest.value < 55) {
        return {
          text: `Bài gần nhất đạt ${latest.display} · Cùng rèn 5 câu bẫy bên dưới để lấy lại nhịp phong độ nhé!`,
          tone: 'focus',
        };
      }
      return {
        text: `Bài gần nhất đạt ${latest.display} · Khởi đầu vững vàng!`,
        tone: latest.value >= 70 ? 'positive' : 'neutral',
      };
    }

    const prevBars = activeBars.slice(0, -1);
    const prevAvg =
      prevBars.reduce((acc, b) => acc + b.value, 0) / Math.max(1, prevBars.length);
    const diff = Math.round(latest.value - prevAvg);

    if (latest.value < 55) {
      return {
        text: `Bài gần nhất đạt ${latest.display} · Cùng rèn 5 câu bẫy bên dưới để lấy lại nhịp phong độ nhé!`,
        tone: 'focus',
      };
    }
    if (latest.value >= 70 || diff > 0) {
      return {
        text:
          diff > 0
            ? `Bài gần nhất đạt ${latest.display} · Tiến bộ +${diff}% so với trung bình trước đó!`
            : `Bài gần nhất đạt ${latest.display} · Giữ vững phong độ tốt!`,
        tone: 'positive',
      };
    }
    return {
      text: `Bài gần nhất đạt ${latest.display} · Duy trì nhịp làm bài ổn định!`,
      tone: 'neutral',
    };
  })();

  return (
    <aside className="today-side" aria-label="Nhận xét và tiến độ">
      {/* Card 1 (Top Priority): Concise Teacher Feedback Box with Real Quote */}
      <div
        data-testid="student-sidebar-feedback-box"
        className="today-side-block space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="today-side-title flex items-center gap-2">
            <MessageSquareText className="w-4 h-4 text-[var(--atelier-muted)] shrink-0" aria-hidden="true" />
            <h2>Nhận xét từ thầy/cô</h2>
          </div>
          {unreadFeedbackCount > 0 ? (
            <span className="text-xs font-semibold text-[var(--atelier-danger)] tabular-nums shrink-0">
              {unreadFeedbackCount} mới
            </span>
          ) : null}
        </div>

        {visibleFeedback.length === 0 && collapsedAutoGradedItems.length === 0 ? (
          <p className="text-xs text-[var(--ux-ink-2)] leading-relaxed">
            Chưa có nhận xét mới.
          </p>
        ) : (
          <div className="space-y-2.5">
            {visibleFeedback.map((item) => (
              <div
                key={item.id}
                className="py-2.5 border-t border-[var(--atelier-rule)] space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs sm:text-[13px] font-extrabold text-[var(--ux-ink)] truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] font-medium text-[var(--ux-ink-2)]">
                      {item.subtitle} · {item.timestamp}
                    </div>
                  </div>
                  {item.badge ? (
                    <span
                      className="text-[11px] font-semibold text-[var(--atelier-muted)] text-right"
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </div>
                {item.note ? (
                  <p className="text-xs text-[var(--ux-ink)] line-clamp-3 leading-relaxed font-medium border-s-2 border-[var(--atelier-sky)] ps-2">
                    “{item.note}”
                  </p>
                ) : null}
                {item.actionLabel && item.onAction ? (
                  <button
                    type="button"
                    onClick={item.onAction}
                    className="today-text-action"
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
                className="today-text-action" aria-expanded={showAllFeedback}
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
                  className="today-text-action" aria-expanded={showCollapsedAuto}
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
                        className="py-2 border-t border-[var(--atelier-rule)] flex items-center justify-between gap-2 text-xs"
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
                            className="today-text-action"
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

      {/* Card 2: Recent Exercise Performance Mini Chart */}
      <div
        data-testid="student-performance-chart"
        className="today-side-block space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="today-side-title flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[var(--ux-accent)]" aria-hidden="true" />
            <h2>Kết quả gần đây</h2>
          </div>
          {activeBars.length > 0 ? (
            <span className="text-[11px] font-semibold text-[var(--ux-ink-2)] tabular-nums">
              {activeBars.length} bài gần nhất
            </span>
          ) : null}
        </div>

        {trendSummary ? (
          <div
            data-testid="student-chart-trend-banner"
            className={`inline-flex items-start gap-2 px-3 py-2 rounded-xl border text-[11px] font-bold leading-snug w-full ${
              trendSummary.tone === 'positive'
                ? 'bg-emerald-50/85 border-emerald-200/80 text-emerald-900'
                : trendSummary.tone === 'focus'
                  ? 'bg-violet-50/85 border-violet-200 text-violet-950'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
            }`}
          >
            {trendSummary.tone === 'positive' ? (
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <Target
                className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                  trendSummary.tone === 'focus' ? 'text-violet-600' : 'text-slate-600'
                }`}
                aria-hidden="true"
              />
            )}
            <span>{trendSummary.text}</span>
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
          <div className="grid gap-1.5 items-end h-32 pt-2" style={{ gridTemplateColumns: `repeat(${Math.min(6, activeBars.length)}, minmax(0, 2.6rem))` }}>
            {activeBars.slice(-6).map((bar, idx, arr) => {
              const isLatest = bar.isLatest ?? idx === arr.length - 1;
              const ratio =
                bar.max > 0
                  ? Math.max(0, Math.min(100, Math.round((bar.value / bar.max) * 100)))
                  : 0;
              const tooltipText = bar.tooltip || `${bar.label}: ${bar.display}`;

              const barFill = isLatest ? 'var(--atelier-ink)' : 'var(--atelier-sky)';

              return (
                <div
                  key={`${bar.label}-${bar.subLabel ?? ''}-${idx}`}
                  title={tooltipText}
                  tabIndex={0}
                  className="group relative flex flex-col items-center justify-end h-full gap-1 cursor-pointer focus:outline-none"
                >
                  <div className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus:opacity-100 transition-opacity absolute bottom-full inset-x-0 z-20 break-words px-1.5 py-1 rounded bg-[var(--atelier-ink)] text-white text-[10px] font-semibold">
                    {tooltipText}
                  </div>
                  <span
                    className={`text-[11px] font-extrabold tabular-nums ${
                      isLatest ? 'text-[var(--atelier-ink)]' : 'text-[var(--ux-ink)]'
                    }`}
                  >
                    {bar.display}
                  </span>
                  <div
                    className={`w-full flex-1 flex items-end rounded-lg overflow-hidden p-0.5 ${
                      isLatest
                        ? 'bg-[var(--atelier-inset)]'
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
                  <div className="flex flex-col items-center leading-tight pt-0.5 text-center">
                    <span
                      className={`text-[10.5px] whitespace-nowrap ${
                        isLatest
                          ? 'font-extrabold text-[var(--ux-ink)]'
                          : 'font-semibold text-[var(--ux-ink)]'
                      }`}
                    >
                      {bar.label}
                    </span>
                    {bar.subLabel ? (
                      <span
                        className={`text-[9.5px] tabular-nums whitespace-nowrap ${
                          isLatest && bar.subLabel === 'Mới'
                            ? 'font-extrabold text-[var(--atelier-ink)]'
                            : 'font-medium text-slate-400'
                        }`}
                      >
                        {bar.subLabel}
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-[var(--ux-ink-2)] leading-relaxed">
            Điểm số sẽ hiện ở đây sau khi em hoàn thành bài tập.
          </p>
        )}
      </div>
    </aside>
  );
};

