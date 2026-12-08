import React from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Headphones,
  Layers,
  Play,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  DailyGuidedSessionPlan,
  DailyGuidedStageId,
} from '../../utils/dailySessionPlanner';

interface DailyGuidedSessionHeroCardProps {
  plan: DailyGuidedSessionPlan;
  onStartSession: () => void;
  onViewTodaySummary?: () => void;
}

const STAGE_ICON_MAP: Record<
  DailyGuidedStageId,
  React.ComponentType<{ className?: string }>
> = {
  vocab_warmup: Layers,
  error_lock: ShieldCheck,
  reflex_boost: Headphones,
};

export const DailyGuidedSessionHeroCard: React.FC<DailyGuidedSessionHeroCardProps> = ({
  plan,
  onStartSession,
  onViewTodaySummary,
}) => {
  const {
    stages,
    activeStages,
    estimatedTotalMinutes,
    isAllClearToday,
    hasCompletedSessionToday,
    persisted,
  } = plan;

  const doneOrSkippedCount = stages.filter((s) => s.status !== 'pending').length;
  const completedRealCount = stages.filter((s) => s.status === 'completed').length;
  const progressPct = isAllClearToday
    ? 100
    : Math.round((doneOrSkippedCount / Math.max(1, stages.length)) * 100);

  const hasPartialProgress = !isAllClearToday && plan.completedTodayTotal > 0;

  return (
    <section
      data-testid="daily-guided-session-hero"
      className={`relative overflow-hidden rounded-[24px] p-5 sm:p-6 transition-all ${
        isAllClearToday
          ? 'bg-gradient-to-br from-emerald-950 via-teal-900 to-slate-900 text-white shadow-lg ring-1 ring-emerald-400/30'
          : 'bg-gradient-to-br from-[#16151B] via-[#1E1B3A] to-[#2B2467] text-white shadow-lg ring-1 ring-violet-400/25'
      }`}
    >
      {/* Subtle ambient glow */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -right-14 -top-16 h-52 w-52 rounded-full blur-3xl ${
          isAllClearToday ? 'bg-emerald-400/20' : 'bg-violet-500/25'
        }`}
      />

      <div className="relative z-10 space-y-5">
        {/* Top row: Eyebrow + Time/Status Pill */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-violet-100 ring-1 ring-white/15">
            {isAllClearToday ? (
              <Award className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            )}
            <span>
              {isAllClearToday
                ? 'Đã hoàn thành xuất sắc mục tiêu hôm nay'
                : 'Phiên học dẫn dắt · Chống ngộp 15 phút'}
            </span>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold tabular-nums text-white/90">
            <Clock className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            {isAllClearToday ? (
              <span>Hoàn tất 100% chặng hôm nay</span>
            ) : (
              <span>
                Khoảng {estimatedTotalMinutes} phút · {activeStages.length} chặng gọn nhẹ
              </span>
            )}
          </div>
        </div>

        {/* Headline + CTA */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white leading-snug">
              {isAllClearToday
                ? hasCompletedSessionToday
                  ? 'Tuyệt vời! Em đã hoàn thành xuất sắc phiên học 15 phút hôm nay'
                  : 'Hôm nay không còn từ hay câu yếu tồn đọng!'
                : hasPartialProgress
                  ? `Tiếp tục chặng còn lại — chỉ khoảng ${estimatedTotalMinutes} phút nữa`
                  : 'Không cần phân vân chọn bài — bắt đầu ngay lộ trình 3 chặng gọn nhẹ'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
              {isAllClearToday ? (
                persisted.vocabReviewedCount > 0 ||
                persisted.errorsLockedCount > 0 ||
                persisted.reflexCompletedCount > 0 ? (
                  <span>
                    Hôm nay em đã ôn{' '}
                    <strong className="text-emerald-300">
                      {persisted.vocabReviewedCount} từ vựng
                    </strong>
                    , khóa chắc{' '}
                    <strong className="text-emerald-300">
                      {persisted.errorsLockedCount} câu lỗi cũ
                    </strong>{' '}
                    và rèn{' '}
                    <strong className="text-emerald-300">
                      {persisted.reflexCompletedCount} hoạt động phản xạ
                    </strong>
                    . Em có thể xem tổng kết hoặc làm thêm đề mới bên dưới.
                  </span>
                ) : (
                  <span>
                    Từ vựng SRS và câu yếu đã qua khóa 24h đều đã sạch sẽ. Em có thể mở đề mới hoặc đọc mở rộng ngay bên dưới nhé!
                  </span>
                )
              ) : (
                <span>
                  Hệ thống tự chọn sẵn tối đa{' '}
                  <strong className="text-white">
                    {plan.stage1.remainingCount} từ vựng
                  </strong>
                  {plan.stage2.remainingCount > 0
                    ? ` → ${plan.stage2.remainingCount} câu lỗi cũ`
                    : ''}
                  {plan.stage3.remainingCount > 0
                    ? ` → ${plan.stage3.remainingCount} bài phản xạ`
                    : ''}{' '}
                  đúng thứ tự tối ưu trí nhớ.
                </span>
              )}
            </p>
          </div>

          <div className="shrink-0 flex flex-wrap items-center gap-2.5">
            {isAllClearToday ? (
              hasCompletedSessionToday && onViewTodaySummary ? (
                <button
                  type="button"
                  onClick={onViewTodaySummary}
                  className="inline-flex items-center justify-center gap-2 px-5 h-12 rounded-2xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-sm shadow-md transition-all"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Xem tổng kết hôm nay</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-2 px-4 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-300/40 text-emerald-100 text-xs font-extrabold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                  <span>Đã sạch nhiệm vụ dẫn dắt</span>
                </div>
              )
            ) : (
              <button
                type="button"
                data-testid="start-daily-guided-session-btn"
                onClick={onStartSession}
                className="inline-flex items-center justify-center gap-2.5 px-6 h-12 rounded-2xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 hover:brightness-105 active:scale-[0.99] text-slate-950 font-extrabold text-sm sm:text-[15px] shadow-lg shadow-amber-500/20 transition-all"
              >
                <Play className="w-4 h-4 fill-slate-950 shrink-0" aria-hidden="true" />
                <span>
                  {hasPartialProgress
                    ? 'Tiếp tục Phiên học 15 phút Hôm nay'
                    : 'Bắt đầu Phiên học 15 phút Hôm nay'}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* 3-Stage Daily Progress Bar + Cards */}
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-200/80 tabular-nums">
            <span>Tiến độ 3 chặng hôm nay</span>
            <span>
              {completedRealCount > 0
                ? `${completedRealCount} chặng đã hoàn thành`
                : `${activeStages.length} chặng sẵn sàng`}{' '}
              · {progressPct}%
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              style={{ width: `${Math.max(isAllClearToday ? 100 : 8, progressPct)}%` }}
              className={`h-full rounded-full transition-all duration-500 ${
                isAllClearToday
                  ? 'bg-gradient-to-r from-emerald-400 to-teal-300'
                  : 'bg-gradient-to-r from-amber-300 via-violet-400 to-indigo-300'
              }`}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            {stages.map((st) => {
              const Icon = STAGE_ICON_MAP[st.id];
              const isCompleted = st.status === 'completed';
              const isSkipped = st.status === 'skipped';
              return (
                <div
                  key={st.id}
                  className={`rounded-2xl px-3.5 py-2.5 border transition-colors ${
                    isCompleted
                      ? 'bg-emerald-500/15 border-emerald-400/40'
                      : isSkipped
                        ? 'bg-white/5 border-white/10 opacity-75'
                        : 'bg-white/10 border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-white">
                      <Icon className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                      <span>
                        Chặng {st.stageNumber}: {st.title}
                      </span>
                    </span>
                    <span
                      className={`text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full ${
                        isCompleted
                          ? 'bg-emerald-400/25 text-emerald-200'
                          : isSkipped
                            ? 'bg-white/10 text-slate-300'
                            : 'bg-amber-400/25 text-amber-200'
                      }`}
                    >
                      {isCompleted
                        ? '✓ Xong'
                        : isSkipped
                          ? 'Bỏ qua'
                          : `${st.remainingCount} mục · ${st.durationLabel}`}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-200/80 line-clamp-1">
                    {st.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
