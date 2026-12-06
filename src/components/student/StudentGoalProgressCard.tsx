import React from 'react';
import { ArrowRight, CheckCircle2, Sparkles, Target } from 'lucide-react';

export interface StudentGoalTrackItem {
  id: string;
  track: 'toeic' | 'ielts' | 'thptqg' | 'communication';
  label: string;
  shortLabel: string;
  unit: string;
  baseline: number | null;
  current: number | null;
  target: number | null;
  targetDisplay: string;
  currentLevelText?: string;
}

export interface StudentGoalProgressCardProps {
  goalTracks: readonly StudentGoalTrackItem[];
  completedTasksCount: number;
  totalTasksCount: number;
  cumulativeAccuracyPct: number | null;
  onOpenInsights: () => void;
}

function formatScoreNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function computeCaseAMetrics(item: StudentGoalTrackItem) {
  const { baseline, current, target, track } = item;
  if (
    baseline === null ||
    baseline <= 0 ||
    current === null ||
    current <= 0 ||
    target === null ||
    target <= 0
  ) {
    return null;
  }
  const minStep = track === 'toeic' ? 5 : 0.1;
  const totalGap = Math.max(minStep, Number((target - baseline).toFixed(1)));
  const deltaEarned = Number((current - baseline).toFixed(1));
  const scoreProgressPct =
    deltaEarned <= 0
      ? 0
      : Math.min(100, Math.max(0, Math.round((deltaEarned / totalGap) * 100)));

  return {
    baseline,
    current,
    target,
    totalGap,
    deltaEarned,
    scoreProgressPct,
  };
}

export const StudentGoalProgressCard: React.FC<StudentGoalProgressCardProps> = ({
  goalTracks,
  completedTasksCount,
  totalTasksCount,
  cumulativeAccuracyPct,
  onOpenInsights,
}) => {
  const primary = goalTracks[0] ?? null;
  const secondaryTracks = goalTracks.slice(1);
  const taskCompletionPct =
    totalTasksCount > 0
      ? Math.min(100, Math.max(0, Math.round((completedTasksCount / totalTasksCount) * 100)))
      : 0;

  const primaryCaseA = primary ? computeCaseAMetrics(primary) : null;

  const topRightBadgeText = primaryCaseA
    ? primaryCaseA.deltaEarned <= 0
      ? '0% chặng đường · Bắt đầu tăng tốc'
      : `${primaryCaseA.scoreProgressPct}% mục tiêu`
    : `${taskCompletionPct}% bài giao`;

  return (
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
        {/* Header Badge Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-bold uppercase tracking-wider text-white/85">
            <Target className="w-3.5 h-3.5 text-[#9B8CFF]" aria-hidden="true" />
            <span>Mục tiêu điểm số</span>
          </span>
          <span className="text-xs font-extrabold text-[#47DFB8] tabular-nums text-right">
            {topRightBadgeText}
          </span>
        </div>

        {/* Primary Track Body */}
        {primary && primaryCaseA ? (
          <div className="space-y-3">
            <div className="text-xs font-semibold text-white/70">
              {primary.label}
            </div>

            {/* 3 Verified Milestones: Baseline -> Current -> Target */}
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-white/[0.06] border border-white/10 p-3 tabular-nums">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">
                  Đầu vào
                </div>
                <div className="text-base font-extrabold text-white/90 mt-0.5">
                  {formatScoreNumber(primaryCaseA.baseline)}
                </div>
              </div>
              <div className="border-x border-white/10 px-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#47DFB8]">
                  Hiện tại
                </div>
                <div className="text-xl font-extrabold text-white mt-0.5">
                  {formatScoreNumber(primaryCaseA.current)}
                </div>
              </div>
              <div className="pl-1 text-right">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#9B8CFF]">
                  Mục tiêu
                </div>
                <div className="text-base font-extrabold text-white/95 mt-0.5">
                  {primary.targetDisplay}
                </div>
              </div>
            </div>

            {/* Delta Progress Bar */}
            <div className="space-y-1.5">
              <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-700 ease-out"
                  style={{
                    width: `${primaryCaseA.scoreProgressPct}%`,
                    background: 'var(--ux-grad)',
                  }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-white/75 tabular-nums">
                <span>
                  {primaryCaseA.deltaEarned > 0
                    ? `+${formatScoreNumber(primaryCaseA.deltaEarned)} / ${formatScoreNumber(
                        primaryCaseA.totalGap
                      )}${primary.unit} đã tiến bộ`
                    : `Mục tiêu tăng +${formatScoreNumber(primaryCaseA.totalGap)}${primary.unit} từ đầu vào`}
                </span>
                {primaryCaseA.deltaEarned > 0 ? (
                  <span className="inline-flex items-center gap-1 text-[#47DFB8]">
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    Đúng tiến độ
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            <div>
              <div className="text-xl font-extrabold tracking-tight text-white tabular-nums">
                {primary
                  ? primary.track === 'communication'
                    ? `Mục tiêu: ${primary.targetDisplay}`
                    : `Đích đến: ${primary.shortLabel} ${primary.targetDisplay}`
                  : 'Tiến độ học tập'}
              </div>
              <p className="text-[11px] font-medium text-white/65 mt-1 leading-relaxed">
                {primary?.baseline && primary.baseline > 0
                  ? `Đầu vào: ${formatScoreNumber(primary.baseline)}${primary.unit} · Đang tích lũy điểm luyện tập`
                  : primary?.track === 'communication' && primary.currentLevelText
                    ? `Hiện tại: ${primary.currentLevelText} · Theo dõi tiến độ bài giao`
                    : 'Chưa có điểm bài thi định kỳ · Theo dõi qua bài tập thực tế'}
              </p>
            </div>

            {/* Real Task Completion Progress Bar */}
            <div className="space-y-1.5">
              <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-700 ease-out"
                  style={{
                    width: `${taskCompletionPct}%`,
                    background: 'var(--ux-grad)',
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-semibold text-white/75 tabular-nums">
                <span>
                  {taskCompletionPct}% bài giao ({completedTasksCount}/{totalTasksCount} bài)
                </span>
              </div>
            </div>

            {/* 2 Real Metric Tiles */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 px-3 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">
                  Độ chính xác tích lũy
                </div>
                <div className="text-base font-extrabold text-white mt-0.5 tabular-nums">
                  {cumulativeAccuracyPct !== null ? `${cumulativeAccuracyPct}%` : 'Chưa có bài'}
                </div>
              </div>
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 px-3 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">
                  Bài tập đã hoàn tất
                </div>
                <div className="text-base font-extrabold text-[#47DFB8] mt-0.5 tabular-nums inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {completedTasksCount}/{totalTasksCount} bài
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Secondary Tracks (when student is enrolled in multiple tracks) */}
        {secondaryTracks.length > 0 ? (
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            {secondaryTracks.map((sec) => {
              const secCaseA = computeCaseAMetrics(sec);
              return (
                <div key={sec.id} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
                    <span className="font-semibold text-white/75">{sec.label}</span>
                    {secCaseA ? (
                      <span className="font-bold text-white">
                        {formatScoreNumber(secCaseA.baseline)} → {formatScoreNumber(secCaseA.current)} →{' '}
                        {sec.targetDisplay}{' '}
                        <span className="text-[#47DFB8]">({secCaseA.scoreProgressPct}%)</span>
                      </span>
                    ) : (
                      <span className="font-bold text-white/85">
                        Đích đến: {sec.shortLabel} {sec.targetDisplay}
                      </span>
                    )}
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-700 ease-out"
                      style={{
                        width: `${secCaseA ? secCaseA.scoreProgressPct : taskCompletionPct}%`,
                        background: 'var(--ux-grad)',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}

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
  );
};
