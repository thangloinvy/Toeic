import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Flag,
  Map as MapIcon,
  Target,
} from 'lucide-react';
import {
  TRACK_META,
  type ErrorBankRecord,
  type JourneyActionType,
  type ProgressCalculationResult,
  type SpeedReadingAttemptRecord,
  type StudentJourneyRailRecord,
  type StudentTrackId,
} from '../../types';
import { computeJourneyRailViews } from '../../utils/journeyRailsEngine';
import {
  buildStudentTrackGoals,
  type StudentGoalClassHint,
  type StudentGoalInput,
  type StudentTrackGoalItem,
} from '../../utils/studentGoalProfile';
import { Button } from '../ui/button';
import { SpotlightCard } from '../ui/magic';
import { StudentJourneyRailMap } from './StudentJourneyRailMap';

interface CompactJourneyBarProps {
  progressResult?: ProgressCalculationResult | null;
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
  journeyRails?: readonly StudentJourneyRailRecord[];
  errorBank?: readonly ErrorBankRecord[];
  speedReadingAttempts?: readonly SpeedReadingAttemptRecord[];
  completedTasksCount: number;
  totalTasksCount: number;
  cumulativeAccuracyPct: number | null;
  writingCompletedCount?: number;
  speakingCompletedCount?: number;
  clinicCompletedCount?: number;
  readingCompletedCount?: number;
  onNavigateAction?: (target: string) => void;
  onOpenPinnedAction?: (action: { type: JourneyActionType; id?: string | null }) => void;
}

export const CompactJourneyBar: React.FC<CompactJourneyBarProps> = ({
  goalTargetLabel,
  student,
  enrolledClasses,
  trackGoals,
  journeyRails = [],
  errorBank = [],
  speedReadingAttempts = [],
  writingCompletedCount = 0,
  speakingCompletedCount = 0,
  clinicCompletedCount = 0,
  readingCompletedCount = 0,
  onOpenPinnedAction,
}) => {
  const [expanded, setExpanded] = useState(false);

  const effectiveGoals = useMemo(() => {
    if (trackGoals && trackGoals.length > 0) return trackGoals;
    if (student) return buildStudentTrackGoals(student, enrolledClasses);
    return [];
  }, [trackGoals, student, enrolledClasses]);

  const [selectedTrack, setSelectedTrack] = useState<StudentTrackId>(
    () => effectiveGoals[0]?.track ?? 'toeic'
  );

  useEffect(() => {
    if (
      effectiveGoals.length > 0 &&
      !effectiveGoals.some((g) => g.track === selectedTrack)
    ) {
      setSelectedTrack(effectiveGoals[0].track);
    }
  }, [effectiveGoals, selectedTrack]);

  const activeGoal =
    effectiveGoals.find((g) => g.track === selectedTrack) ?? effectiveGoals[0] ?? null;

  const computed = useMemo(() => {
    if (!activeGoal) return null;
    return computeJourneyRailViews({
      track: activeGoal.track,
      goal: activeGoal,
      student,
      records: journeyRails,
      signals: {
        errorBank,
        speedReadingAttempts,
        writingCompletedCount,
        speakingCompletedCount,
        clinicCompletedCount,
        readingCompletedCount,
      },
    });
  }, [
    activeGoal,
    student,
    journeyRails,
    errorBank,
    speedReadingAttempts,
    writingCompletedCount,
    speakingCompletedCount,
    clinicCompletedCount,
    readingCompletedCount,
  ]);

  const compactPositionText = useMemo(() => {
    if (!computed || computed.rails.length === 0) return 'Đang mở lộ trình';
    return computed.rails
      .slice(0, 3)
      .map((r) => `${r.shortLabel} C${r.currentGate}`)
      .join(' · ');
  }, [computed]);

  const canExpand = Boolean(activeGoal && computed);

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
                  {activeGoal?.shortBadge ?? goalTargetLabel ?? 'Lộ trình cá nhân'}
                </div>
              )}
            </div>
          </div>

          <div className="hidden sm:block h-7 w-px bg-[var(--atelier-rule)] shrink-0" />

          {/* Item 2: Vị trí hiện tại (các đường ray) */}
          <div className="flex items-center gap-2 min-w-0">
            <MapIcon className="w-3.5 h-3.5 text-indigo-600 shrink-0" aria-hidden="true" />
            <div className="leading-tight min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--atelier-muted)]">
                Vị trí hiện tại
              </div>
              <div className="text-xs sm:text-sm font-bold text-slate-800 truncate tabular-nums">
                {compactPositionText}
              </div>
            </div>
          </div>

          {/* Item 3: Mốc nhỏ tuần này (chỉ hiện khi giáo viên đã ghim) */}
          {computed?.pinnedGoal ? (
            <>
              <div className="hidden md:block h-7 w-px bg-[var(--atelier-rule)] shrink-0" />
              <div className="flex items-center gap-2 min-w-0 max-w-md">
                <Flag className="w-3.5 h-3.5 text-[var(--atelier-accent)] shrink-0" aria-hidden="true" />
                <div className="leading-tight min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--atelier-accent)]">
                    Mốc tuần này
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      {computed.pinnedGoal.goalText}
                    </span>
                    {computed.pinnedGoal.actionType && onOpenPinnedAction ? (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenPinnedAction({
                            type: computed.pinnedGoal!.actionType!,
                            id: computed.pinnedGoal!.actionId,
                          })
                        }
                        className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[var(--atelier-accent)] hover:underline shrink-0"
                      >
                        Làm ngay <ArrowRight className="w-3 h-3" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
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
            <span>{expanded ? 'Thu gọn bản đồ' : 'Xem bản đồ hành trình'}</span>
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
          </Button>
        ) : null}
      </div>

      {expanded && activeGoal && computed ? (
        <div className="p-4 sm:p-5 bg-[var(--atelier-paper)] border-t border-[var(--atelier-rule)]">
          <StudentJourneyRailMap
            activeGoal={activeGoal}
            trackGoals={effectiveGoals}
            onSelectTrack={setSelectedTrack}
            rails={computed.rails}
            pinnedGoal={computed.pinnedGoal}
            latestTeacherUpdateAt={computed.latestTeacherUpdateAt}
            onOpenPinnedAction={onOpenPinnedAction}
            compact
          />
        </div>
      ) : null}
    </SpotlightCard>
  );
};
