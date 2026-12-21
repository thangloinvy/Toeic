import React from 'react';
import { ArrowRight, Compass, Flag, Sparkles } from 'lucide-react';
import {
  TRACK_META,
  type ComputedJourneyRailView,
  type JourneyActionType,
  type PinnedWeeklyGoalView,
} from '../../types';
import type { StudentTrackGoalItem } from '../../utils/studentGoalProfile';
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs';

export interface StudentJourneyRailMapProps {
  activeGoal: StudentTrackGoalItem;
  trackGoals: readonly StudentTrackGoalItem[];
  onSelectTrack?: (track: StudentTrackGoalItem['track']) => void;
  rails: readonly ComputedJourneyRailView[];
  pinnedGoal: PinnedWeeklyGoalView | null;
  latestTeacherUpdateAt: string | null;
  onOpenPinnedAction?: (action: { type: JourneyActionType; id?: string | null }) => void;
  compact?: boolean;
}

function formatShortDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
}

export const StudentJourneyRailMap: React.FC<StudentJourneyRailMapProps> = ({
  activeGoal,
  trackGoals,
  onSelectTrack,
  rails,
  pinnedGoal,
  latestTeacherUpdateAt,
  onOpenPinnedAction,
  compact = false,
}) => {
  const updatedLabel = formatShortDate(latestTeacherUpdateAt);

  return (
    <section
      data-testid={`track-roadmap-${activeGoal.track}`}
      className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl shadow-xs overflow-hidden"
    >
      {/* Header: 5-second clarity — track target & teacher-updated stamp */}
      <div className="px-4 sm:px-5 py-4 border-b border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${TRACK_META[activeGoal.track].badgeClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${TRACK_META[activeGoal.track].dotClass}`} />
              {TRACK_META[activeGoal.track].label}
            </span>
            {updatedLabel ? (
              <span className="text-[11px] font-medium text-[var(--fc-ui-muted)]">
                Cập nhật bởi thầy/cô: {updatedLabel}
              </span>
            ) : (
              <span className="text-[11px] font-medium text-[var(--fc-ui-muted)]">
                Lộ trình cá nhân hóa
              </span>
            )}
          </div>
          <h2
            className="text-lg sm:text-xl font-semibold text-[var(--fc-ui-text)] mt-1.5 tracking-tight"
            style={{ fontFamily: 'var(--fc-font-display)' }}
          >
            Hành trình chinh phục {activeGoal.shortBadge}
          </h2>
        </div>

        {trackGoals.length > 1 && onSelectTrack ? (
          <div data-testid="multi-track-goal-switcher">
            <Tabs
              value={activeGoal.track}
              onValueChange={(val) => onSelectTrack(val as StudentTrackGoalItem['track'])}
              className="w-auto"
            >
              <TabsList className="bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)] p-1 rounded-xl h-auto flex-wrap">
                {trackGoals.map((goal) => {
                  const meta = TRACK_META[goal.track];
                  return (
                    <TabsTrigger
                      key={goal.track}
                      value={goal.track}
                      className="rounded-lg px-2.5 py-1 text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-[var(--fc-ui-text)] data-[state=active]:shadow-xs"
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                      <span>{goal.compactBadge}</span>
                    </TabsTrigger>
                  );
                })}
              </TabsList>
            </Tabs>
          </div>
        ) : null}
      </div>

      {/* Competency Rails — NO percentages, NO raw error codes */}
      <div className={compact ? 'p-4 space-y-4' : 'p-4 sm:p-6 space-y-5'}>
        {rails.map((rail) => (
          <div
            key={rail.railKey}
            data-testid={`journey-rail-${rail.railKey}`}
            className="space-y-2 pb-4 last:pb-0 border-b last:border-b-0 border-[var(--fc-ui-divider)]/70"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-[var(--fc-ui-text)]">
                  {rail.label}
                </span>
                {rail.gateCheckState === 'mastered' ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-fc-success-bg text-fc-success-ink border border-fc-success/30">
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    Vững mục tiêu
                  </span>
                ) : null}
              </div>

              {/* 3 subtle weekly momentum dots inside the current gate */}
              <div
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--fc-ui-muted)]"
                aria-label={`Đã hoàn thành ${rail.effectiveSubSteps} trên 3 bước nhỏ của cổng này`}
                title={`Đã hoàn thành ${rail.effectiveSubSteps}/3 bước nhỏ của cổng này`}
              >
                <span className="hidden sm:inline">Nhịp cổng này:</span>
                <span className="inline-flex items-center gap-1" aria-hidden="true">
                  {[1, 2, 3].map((step) => {
                    const filled = rail.effectiveSubSteps >= step;
                    return (
                      <span
                        key={step}
                        className={
                          filled
                            ? 'w-2 h-2 rounded-full bg-[var(--fc-study-primary)]'
                            : 'w-2 h-2 rounded-full border border-fc-control bg-white'
                        }
                      />
                    );
                  })}
                </span>
              </div>
            </div>

            {/* 5-stop horizontal rail */}
            <div className="relative pt-1 pb-1">
              <div className="flex items-center justify-between gap-1">
                {rail.definition.gates.map((stop, idx) => {
                  const isCompleted = stop.gate < rail.currentGate;
                  const isCurrent = stop.gate === rail.currentGate;
                  const lineCompleted = stop.gate < rail.currentGate;

                  return (
                    <React.Fragment key={stop.gate}>
                      <div className="flex flex-col items-center shrink-0 min-w-[3.2rem] sm:min-w-[4.2rem]">
                        <span
                          className={
                            isCurrent
                              ? 'w-4 h-4 rounded-full bg-[var(--fc-study-primary)] ring-4 ring-fc-selected-border border-2 border-white shadow-xs transition-all'
                              : isCompleted
                                ? 'w-3.5 h-3.5 rounded-full bg-[var(--fc-ui-text)] border-2 border-white'
                                : 'w-3.5 h-3.5 rounded-full bg-white border-2 border-fc-control'
                          }
                          aria-current={isCurrent ? 'step' : undefined}
                        />
                        <span
                          className={
                            isCurrent
                              ? 'mt-1.5 text-[11px] font-extrabold text-[var(--fc-study-primary)] tabular-nums text-center leading-tight'
                              : isCompleted
                                ? 'mt-1.5 text-[11px] font-semibold text-[var(--fc-ui-text)] tabular-nums text-center leading-tight'
                                : 'mt-1.5 text-[11px] font-medium text-[var(--fc-ui-muted)] tabular-nums text-center leading-tight'
                          }
                        >
                          {stop.stopLabel}
                        </span>
                      </div>

                      {idx < 4 ? (
                        <div
                          aria-hidden="true"
                          className={
                            lineCompleted
                              ? 'flex-1 h-[3px] -mt-5 rounded-full bg-[var(--fc-ui-text)]'
                              : 'flex-1 h-0 -mt-5 border-t-2 border-dashed border-fc-control'
                          }
                        />
                      ) : null}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            <p className="text-xs text-[var(--fc-ui-muted)] leading-relaxed">
              <span className="font-semibold text-[var(--fc-ui-text)]">
                Đang ở Cổng {rail.currentGate}:
              </span>{' '}
              {rail.gateSpec.shortTitle}
            </p>
          </div>
        ))}

        {/* Strictly 1 Teacher-Pinned Weekly Goal */}
        <div
          data-testid="student-pinned-weekly-goal"
          className={
            pinnedGoal
              ? 'rounded-xl border border-fc-selected-border/80 bg-[var(--fc-study-selected)]/60 p-4 flex flex-wrap items-center justify-between gap-3'
              : 'rounded-xl border border-dashed border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] px-4 py-3 flex items-center gap-2.5 text-xs text-[var(--fc-ui-muted)]'
          }
        >
          {pinnedGoal ? (
            <>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--fc-study-primary)]">
                  <Flag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Mốc nhỏ tuần này · Thầy/cô chốt ({pinnedGoal.railLabel})</span>
                </div>
                <p className="text-sm font-semibold text-[var(--fc-ui-text)] leading-snug">
                  “{pinnedGoal.goalText}”
                </p>
              </div>

              {pinnedGoal.actionType && onOpenPinnedAction ? (
                <button
                  type="button"
                  onClick={() =>
                    onOpenPinnedAction({
                      type: pinnedGoal.actionType!,
                      id: pinnedGoal.actionId,
                    })
                  }
                  className="inline-flex items-center gap-1.5 min-h-10 px-3.5 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold transition-colors shrink-0"
                >
                  <span>{pinnedGoal.actionLabel || 'Luyện mốc này ngay'}</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>
              ) : null}
            </>
          ) : (
            <>
              <Compass className="w-4 h-4 shrink-0 text-[var(--fc-ui-muted)]" aria-hidden="true" />
              <span>
                Thầy/cô sẽ ghim một mốc nhỏ trọng tâm cho tuần này ngay tại đây. Cứ duy trì bài
                tập được giao là các bước nhỏ sẽ tự sáng lên.
              </span>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
