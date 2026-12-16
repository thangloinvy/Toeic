import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flag,
  Map as MapIcon,
  Target,
} from 'lucide-react';
import { TRACK_META, type ProgressCalculationResult } from '../../types';
import { calculateMultiTrackProgress } from '../../utils/progressEngine';
import {
  buildStudentTrackGoals,
  type StudentGoalClassHint,
  type StudentGoalInput,
  type StudentTrackGoalItem,
} from '../../utils/studentGoalProfile';
import { MilestoneRoadmapCard } from '../MilestoneRoadmapCard';
import { MultiTrackRoadmapSection } from '../MultiTrackRoadmapSection';
import { Button } from '../ui/button';
import { Progress } from '../ui/progress';
import { SpotlightCard } from '../ui/magic';

interface CompactJourneyBarProps {
  progressResult: ProgressCalculationResult | null;
  goalTargetLabel?: string;
  student?:
    | (StudentGoalInput & {
        id?: string;
        name?: string;
        completed_sessions?: number;
        total_sessions?: number;
      })
    | null;
  enrolledClasses?: readonly StudentGoalClassHint[];
  trackGoals?: readonly StudentTrackGoalItem[];
  completedTasksCount: number;
  totalTasksCount: number;
  cumulativeAccuracyPct: number | null;
  writingCompletedCount?: number;
  speakingCompletedCount?: number;
  clinicCompletedCount?: number;
  onNavigateAction?: (target: string) => void;
}

export const CompactJourneyBar: React.FC<CompactJourneyBarProps> = ({
  progressResult,
  goalTargetLabel,
  student,
  enrolledClasses,
  trackGoals,
  completedTasksCount,
  totalTasksCount,
  cumulativeAccuracyPct,
  writingCompletedCount = 0,
  speakingCompletedCount = 0,
  clinicCompletedCount = 0,
  onNavigateAction,
}) => {
  const [expanded, setExpanded] = useState(false);

  const effectiveGoals = useMemo(() => {
    if (trackGoals && trackGoals.length > 0) return trackGoals;
    if (student) return buildStudentTrackGoals(student, enrolledClasses);
    return [];
  }, [trackGoals, student, enrolledClasses]);

  const primaryGoal = effectiveGoals[0] ?? null;

  const taskPct =
    totalTasksCount > 0
      ? Math.min(100, Math.max(0, Math.round((completedTasksCount / totalTasksCount) * 100)))
      : 0;

  const { currentStationText, progressBarPct } = useMemo(() => {
    if (primaryGoal && primaryGoal.track === 'ielts' && progressResult) {
      const targetBand = primaryGoal.targetNumeric ?? 6.5;
      const baselineBand =
        primaryGoal.baselineNumeric ??
        Math.max(3.5, Number((targetBand - 1.5).toFixed(1)));
      const currentBand = primaryGoal.currentNumeric ?? baselineBand;
      const multi = calculateMultiTrackProgress({
        track: 'ielts',
        summary: progressResult.summary,
        ielts: {
          baselineBand,
          currentBand,
          targetBand,
          listeningBand: primaryGoal.ieltsSkills?.listening ?? null,
          readingBand: primaryGoal.ieltsSkills?.reading ?? null,
          writingBand: primaryGoal.ieltsSkills?.writing ?? null,
          speakingBand: primaryGoal.ieltsSkills?.speaking ?? null,
          writingCompletedCount,
          speakingCompletedCount,
        },
      });
      return {
        currentStationText: multi.headline,
        progressBarPct: Math.min(100, Math.max(0, Math.round(multi.totalPercent))),
      };
    }

    if (primaryGoal && primaryGoal.track === 'thptqg' && progressResult) {
      const targetScore = primaryGoal.targetNumeric ?? 8.5;
      const baselineScore =
        primaryGoal.baselineNumeric ??
        Math.max(4.0, Number((targetScore - 1.5).toFixed(1)));
      const currentScore = primaryGoal.currentNumeric ?? baselineScore;
      const multi = calculateMultiTrackProgress({
        track: 'thptqg',
        summary: progressResult.summary,
        thptqg: {
          baselineScore,
          currentScore,
          targetScore,
          clinicCompletedCount,
          recentExamAccuracyPct: cumulativeAccuracyPct,
        },
      });
      return {
        currentStationText: multi.headline,
        progressBarPct: Math.min(100, Math.max(0, Math.round(multi.totalPercent))),
      };
    }

    if (primaryGoal && primaryGoal.track === 'communication') {
      return {
        currentStationText: primaryGoal.currentLabel
          ? `${primaryGoal.currentLabel} → ${primaryGoal.targetLabel}`
          : primaryGoal.targetLabel,
        progressBarPct: taskPct,
      };
    }

    const stationText = progressResult
      ? `${progressResult.currentMilestone.id}: ${progressResult.currentMilestone.title
          .replace(/^Mốc\s*\d+\s*·\s*/i, '')
          .replace(/^M\d+\s*·\s*/i, '')}`
      : completedTasksCount > 0
        ? 'Đang vào nhịp luyện tập'
        : 'Khởi động lộ trình';

    const pct = Math.min(
      100,
      Math.max(0, progressResult ? Math.round(progressResult.totalPercent) : taskPct)
    );
    return { currentStationText: stationText, progressBarPct: pct };
  }, [
    primaryGoal,
    progressResult,
    writingCompletedCount,
    speakingCompletedCount,
    clinicCompletedCount,
    cumulativeAccuracyPct,
    taskPct,
    completedTasksCount,
  ]);

  const canExpand = Boolean(progressResult || (student && effectiveGoals.length > 0));

  return (
    <SpotlightCard
      data-testid="compact-journey-bar"
      tone="indigo"
      className="overflow-hidden p-0"
    >
      <div className="px-4 sm:px-5 py-3 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3 min-h-[68px]">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 min-w-0 flex-1">
          {/* Item 1: Đích đến */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="w-8 h-8 rounded-xl bg-[var(--atelier-action-soft)] border border-indigo-200/80 text-indigo-700 inline-flex items-center justify-center shrink-0">
              <Target className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="leading-tight">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--atelier-muted)]">
                Đích đến
              </div>
              {effectiveGoals.length > 1 ? (
                <div className="flex flex-wrap items-center gap-1 mt-0.5">
                  {effectiveGoals.map((goal) => {
                    const meta = TRACK_META[goal.track];
                    return (
                      <span
                        key={goal.track}
                        title={goal.shortBadge}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold tabular-nums ${meta.badgeClass}`}
                      >
                        {goal.compactBadge}
                      </span>
                    );
                  })}
                </div>
              ) : (
                <div className="text-sm font-extrabold text-[var(--atelier-ink)] tabular-nums">
                  {primaryGoal?.shortBadge ?? goalTargetLabel ?? 'TOEIC 600+'}
                </div>
              )}
            </div>
          </div>

          <div className="hidden sm:block h-7 w-px bg-[var(--atelier-rule)] shrink-0" />

          {/* Item 2: Chặng hiện tại */}
          <div className="flex items-center gap-2 min-w-0">
            <Flag className="w-3.5 h-3.5 text-indigo-600 shrink-0" aria-hidden="true" />
            <div className="leading-tight min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--atelier-muted)]">
                Chặng hiện tại
              </div>
              <div className="text-xs sm:text-sm font-bold text-slate-800 truncate">
                {currentStationText}
              </div>
            </div>
          </div>

          <div className="hidden md:block h-7 w-px bg-[var(--atelier-rule)] shrink-0" />

          {/* Item 3: Tiến độ bài giao */}
          <div className="flex items-center gap-2 shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
            <div className="leading-tight">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--atelier-muted)]">
                Tiến độ bài giao
              </div>
              <div className="text-xs sm:text-sm font-extrabold text-slate-900 tabular-nums">
                {completedTasksCount}/{totalTasksCount} bài · {taskPct}%
              </div>
            </div>
          </div>

          {cumulativeAccuracyPct !== null ? (
            <>
              <div className="hidden xl:block h-7 w-px bg-[var(--atelier-rule)] shrink-0" />
              {/* Item 4: Chính xác tích lũy */}
              <div className="leading-tight shrink-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--atelier-muted)]">
                  Chính xác tích lũy
                </div>
                <div className="text-xs sm:text-sm font-extrabold text-indigo-700 tabular-nums">
                  {cumulativeAccuracyPct}%
                </div>
              </div>
            </>
          ) : null}
        </div>

        {canExpand ? (
          <Button
            type="button"
            variant={expanded ? 'default' : 'outline'}
            size="sm"
            data-testid="compact-journey-toggle"
            onClick={() => setExpanded((v) => !v)}
            className={
              expanded
                ? 'h-9 rounded-xl bg-[var(--atelier-action)] hover:bg-[var(--atelier-action-hover)] text-white text-xs font-semibold shrink-0'
                : 'h-9 rounded-xl bg-[var(--atelier-paper)] hover:bg-[var(--atelier-inset)] text-slate-800 border-[var(--atelier-rule)] text-xs font-semibold shrink-0'
            }
          >
            <MapIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{expanded ? 'Thu gọn lộ trình' : 'Xem bản đồ lộ trình'}</span>
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
          </Button>
        ) : null}
      </div>

      {/* Slim bottom progress hairline */}
      <Progress
        value={progressBarPct}
        aria-label="Tiến độ lộ trình mục tiêu"
        className="h-1 rounded-none bg-[var(--atelier-inset)] [&_[data-slot=progress-indicator]]:bg-[var(--atelier-accent)]"
      />

      {expanded && canExpand ? (
        <div className="p-4 sm:p-5 bg-[var(--atelier-paper)] border-t border-[var(--atelier-rule)]">
          {student && effectiveGoals.length > 0 ? (
            <MultiTrackRoadmapSection
              student={student}
              enrolledClasses={enrolledClasses}
              progressResult={progressResult}
              viewerRole="student"
              completedTasksCount={completedTasksCount}
              writingCompletedCount={writingCompletedCount}
              speakingCompletedCount={speakingCompletedCount}
              clinicCompletedCount={clinicCompletedCount}
              recentExamAccuracyPct={cumulativeAccuracyPct}
              onNavigateAction={onNavigateAction}
            />
          ) : progressResult ? (
            <MilestoneRoadmapCard
              result={progressResult}
              viewerRole="student"
              completedTasksCount={completedTasksCount}
              onNavigateAction={onNavigateAction}
            />
          ) : null}
        </div>
      ) : null}
    </SpotlightCard>
  );
};
