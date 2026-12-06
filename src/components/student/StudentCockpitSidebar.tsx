import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  MessageSquareHeart,
  Target,
} from 'lucide-react';
import type { LucianBentoMiniBar, LucianBentoTrackBar, LucianTimelineItem } from '../ui/lucian';

interface StudentCockpitSidebarProps {
  trackBars: readonly LucianBentoTrackBar[];
  recentBars: readonly LucianBentoMiniBar[];
  feedbackItems: readonly LucianTimelineItem<'all' | 'redo' | 'exam' | 'writing' | 'speaking'>[];
  onOpenInsights: () => void;
}

const GHOST_BAR_HEIGHTS = [34, 48, 42, 62, 74];

export const StudentCockpitSidebar: React.FC<StudentCockpitSidebarProps> = ({
  trackBars,
  recentBars,
  feedbackItems,
  onOpenInsights,
}) => {
  const [showAllFeedback, setShowAllFeedback] = useState(false);

  const visibleFeedback = showAllFeedback
    ? feedbackItems.slice(0, 8)
    : feedbackItems.slice(0, 3);

  const primaryTrack = trackBars[0];

  return (
    <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-5 min-w-0">
      {/* Card 1: Dark Ink Contrast Goal Card (10% Anchor) */}
      <div className="relative overflow-hidden rounded-[24px] bg-[#16151B] text-[#F4F0E8] p-6 shadow-[0_20px_40px_-20px_rgba(22,21,27,0.45)]">
        {/* Soft ambient radial glows */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full opacity-35 blur-2xl"
          style={{
            background: 'radial-gradient(circle, #6A57F2 0%, transparent 72%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-14 -left-10 w-40 h-40 rounded-full opacity-25 blur-2xl"
          style={{
            background: 'radial-gradient(circle, #1FB89A 0%, transparent 72%)',
          }}
        />

        <div className="relative z-10 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-bold uppercase tracking-wider text-white/85">
              <Target className="w-3.5 h-3.5 text-[#9B8CFF]" aria-hidden="true" />
              <span>Mục tiêu điểm số</span>
            </span>
            {primaryTrack ? (
              <span className="text-xs font-extrabold text-[#47DFB8] tabular-nums">
                {Math.min(100, Math.max(0, primaryTrack.percent))}% lộ trình
              </span>
            ) : null}
          </div>

          <div className="space-y-4">
            {trackBars.map((tb) => {
              const clamped = Math.min(100, Math.max(4, tb.percent));
              return (
                <div key={tb.id} className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-white/75">
                      {tb.label}
                    </span>
                    <div className="flex items-baseline gap-1.5 tabular-nums">
                      <span className="text-2xl font-extrabold tracking-tight text-white">
                        {tb.currentLabel}
                      </span>
                      <span className="text-xs font-semibold text-white/55">
                        → {tb.targetLabel}
                      </span>
                    </div>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-700 ease-out"
                      style={{
                        width: `${clamped}%`,
                        background: 'var(--ux-grad)',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenInsights}
            className="w-full h-10 px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-bold text-white inline-flex items-center justify-between transition-colors"
          >
            <span>Xem chi tiết bản đồ điểm mạnh &amp; yếu</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#9B8CFF]" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Card 2: Performance & Reading Speed Mini Chart */}
      <div className="bg-white rounded-[22px] p-5 shadow-[0_2px_10px_-3px_rgba(22,21,27,0.06)] ring-1 ring-[var(--ux-line)] space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--ux-ink)]">
            <BarChart3 className="w-4 h-4 text-[var(--ux-accent)]" aria-hidden="true" />
            <span>Phong độ &amp; Tốc độ Đọc</span>
          </div>
          {recentBars.length > 0 ? (
            <span className="text-[11px] font-semibold text-[var(--ux-ink-2)] tabular-nums">
              {recentBars.length} lượt gần nhất
            </span>
          ) : null}
        </div>

        {recentBars.length > 0 ? (
          <div className="grid grid-cols-5 sm:grid-cols-6 gap-2.5 items-end h-28 pt-2">
            {recentBars.slice(0, 6).map((bar, idx) => {
              const ratio =
                bar.max > 0 ? Math.max(12, Math.min(100, Math.round((bar.value / bar.max) * 100))) : 20;
              return (
                <div
                  key={`${bar.label}-${idx}`}
                  className="flex flex-col items-center justify-end h-full gap-1.5"
                >
                  <span className="text-[11px] font-bold text-[var(--ux-ink)] tabular-nums">
                    {bar.display}
                  </span>
                  <div className="w-full flex-1 flex items-end bg-[var(--ux-surface-2)] rounded-lg overflow-hidden p-0.5">
                    <div
                      className="w-full rounded-md transition-all duration-500"
                      style={{
                        height: `${ratio}%`,
                        background:
                          idx === 0
                            ? 'var(--ux-grad)'
                            : 'linear-gradient(180deg, rgba(106,87,242,0.55), rgba(106,87,242,0.28))',
                      }}
                    />
                  </div>
                  <span className="text-[10px] font-semibold text-[var(--ux-ink-2)] truncate max-w-full">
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
              Hoàn thành nhiệm vụ đầu tiên để mở khóa biểu đồ tiến độ của em.
            </p>
          </div>
        )}
      </div>

      {/* Card 3: Compact Teacher Feedback Feed */}
      <div className="bg-white rounded-[22px] p-5 shadow-[0_2px_10px_-3px_rgba(22,21,27,0.06)] ring-1 ring-[var(--ux-line)] space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--ux-ink)]">
            <MessageSquareHeart className="w-4 h-4 text-rose-500" aria-hidden="true" />
            <span>Phản hồi mới từ Thầy/Cô</span>
          </div>
          {feedbackItems.length > 0 ? (
            <span className="px-2 py-0.5 rounded-full bg-[var(--ux-surface-2)] text-[11px] font-bold text-[var(--ux-ink-2)] tabular-nums">
              {feedbackItems.length}
            </span>
          ) : null}
        </div>

        {visibleFeedback.length === 0 ? (
          <p className="text-xs text-[var(--ux-ink-2)] leading-relaxed">
            Chưa có nhận xét mới từ thầy/cô — kết quả chấm và góp ý sửa bài sẽ hiện gọn tại đây.
          </p>
        ) : (
          <div className="space-y-2.5">
            {visibleFeedback.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-xl bg-[var(--ux-surface-2)]/70 border border-[var(--ux-line)] space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--ux-ink)] truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-[var(--ux-ink-2)]">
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
                  <p className="text-xs text-[var(--ux-ink-2)] line-clamp-2 leading-relaxed">
                    “{item.note}”
                  </p>
                ) : null}
                {item.actionLabel && item.onAction ? (
                  <button
                    type="button"
                    onClick={item.onAction}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--ux-accent)] hover:underline"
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
                  : `Xem thêm ${feedbackItems.length - 3} phản hồi cũ hơn →`}
              </button>
            ) : null}
          </div>
        )}
      </div>
    </aside>
  );
};
