import { ContextMascot } from '../mascots/ContextMascot';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  MessageSquareText,
} from 'lucide-react';
import type { FcBentoMiniBar, FcTimelineItem } from '../ui/patterns';
import type { StudentProgressCohort } from '../../utils/studentProgressPeriods';
import type { StudentTrackId } from '../../types';
import { momentumService, type StudentDailySessionCloudHistory } from '../../services/modules/momentumService';
import { loadDailySessionProgress } from '../../utils/dailySessionPlanner';
import { getAttemptDateKey } from '../../utils/transferMasteryEngine';
import { Badge } from '../ui/badge';
import { SpotlightCard, StudyStreakCard, type StudyStreakDayBar } from '../ui/magic';
import { StudentProgressPeriods } from './StudentProgressPeriods';

interface StudentCockpitSidebarProps {
  studentId?: string;
  progressCohort: StudentProgressCohort | null;
  today: string;
  activeTracks?: readonly StudentTrackId[];
  speedBars?: readonly FcBentoMiniBar[];
  feedbackItems: readonly FcTimelineItem<'all' | 'redo' | 'exam' | 'writing' | 'speaking'>[];
  collapsedAutoGradedItems?: readonly FcTimelineItem<'all' | 'redo' | 'exam' | 'writing' | 'speaking'>[];
  unreadFeedbackCount?: number;
  streakDays?: number;
  completedToday?: number;
  totalToday?: number;
  completedTasksCount?: number;
  totalTasksCount?: number;
  onStartDailyPractice?: () => void;
  onOpenUnifiedProgress?: () => void;
}

const VI_WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

export const StudentCockpitSidebar: React.FC<StudentCockpitSidebarProps> = ({
  studentId,
  progressCohort,
  today,
  activeTracks,
  speedBars = [],
  feedbackItems,
  collapsedAutoGradedItems = [],
  unreadFeedbackCount = 0,
  streakDays,
  completedToday = 0,
  totalToday = 0,
  completedTasksCount = 0,
  totalTasksCount = 0,
  onStartDailyPractice,
  onOpenUnifiedProgress,
}) => {
  const [showAllFeedback, setShowAllFeedback] = useState(false);
  const [showCollapsedAuto, setShowCollapsedAuto] = useState(false);
  const [cloudStreak, setCloudStreak] = useState<number>(0);
  const [cloudSessions, setCloudSessions] = useState<StudentDailySessionCloudHistory['sessions']>([]);

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    void momentumService
      .getStudentDailySessionHistory(studentId, 7)
      .then((res) => {
        if (!active) return;
        setCloudStreak(res.streak_days);
        setCloudSessions(res.sessions);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [studentId, today]);

  const { weeklyBars, effectiveStreak } = useMemo(() => {
    const baseMs = Date.parse(`${today}T12:00:00+07:00`);
    const safeBaseMs = Number.isNaN(baseMs) ? Date.now() : baseMs;
    const cloudByDay = new Map(cloudSessions.map((s) => [s.date_key, s]));
    const bars: StudyStreakDayBar[] = [];
    let localActiveCount = 0;

    for (let i = 0; i < 7; i++) {
      const dayMs = safeBaseMs - (6 - i) * 86400000;
      const iso = new Date(dayMs).toISOString();
      const dayKey = getAttemptDateKey(iso);
      const cloudRec = cloudByDay.get(dayKey);
      const localRec = studentId ? loadDailySessionProgress(studentId, dayKey) : null;
      const localCount = localRec
        ? localRec.completedVocabCardIds.length +
          localRec.completedErrorIds.length +
          localRec.completedStage2TaskIds.length +
          localRec.completedStage3Ids.length
        : 0;
      const isToday = dayKey === today;
      const dayVal = Math.max(
        cloudRec?.completed_today_total ?? 0,
        localCount,
        isToday ? completedToday : 0
      );
      if (dayVal > 0 || cloudRec?.is_all_clear) {
        localActiveCount += 1;
      }
      const weekday = new Date(`${dayKey}T12:00:00+07:00`).getDay();
      bars.push({
        label: VI_WEEKDAY_SHORT[weekday] ?? 'T?',
        value: dayVal,
        active: isToday,
      });
    }

    return {
      weeklyBars: bars,
      effectiveStreak: Math.max(streakDays ?? 0, cloudStreak, localActiveCount),
    };
  }, [today, studentId, cloudSessions, cloudStreak, completedToday, streakDays]);

  const visibleFeedback = showAllFeedback
    ? feedbackItems.slice(0, 8)
    : feedbackItems.slice(0, 3);

  const showStreakWidget =
    totalTasksCount > 0 || totalToday > 0 || effectiveStreak > 0;

  return (
    <aside className="today-side" aria-label="Nhận xét và tiến độ">
      {showStreakWidget ? (
        <StudyStreakCard
          streakDays={effectiveStreak}
          completedToday={completedToday}
          totalToday={totalToday}
          completedTasksCount={completedTasksCount}
          totalTasksCount={totalTasksCount}
          weeklyBars={weeklyBars}
          onStartPractice={onStartDailyPractice}
        />
      ) : null}

      {/* Card 1 (Top Priority): Concise Teacher Feedback Box with Real Quote */}
      <SpotlightCard
        tone="indigo"
        data-testid="student-sidebar-feedback-box"
        className="p-4 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="today-side-title flex items-center gap-2">
            <MessageSquareText className="w-4 h-4 text-fc-primary shrink-0" aria-hidden="true" />
            <h2>Nhận xét từ thầy/cô</h2>
          </div>
          {visibleFeedback.some(item => item.note) && <ContextMascot kind="avatar" className="ml-auto block size-9" />}
          {unreadFeedbackCount > 0 ? (
            <Badge
              variant="destructive"
              className="bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-fc-error/30 font-bold tabular-nums shrink-0"
            >
              {unreadFeedbackCount} mới
            </Badge>
          ) : null}
        </div>

        {visibleFeedback.length === 0 && collapsedAutoGradedItems.length === 0 ? (
          <p className="text-xs text-[var(--fc-ui-muted)] leading-relaxed">
            Chưa có nhận xét mới.
          </p>
        ) : (
          <div className="space-y-2.5">
            {visibleFeedback.map((item) => (
              <div
                key={item.id}
                className="py-2.5 border-t border-[var(--fc-ui-divider)] space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs sm:text-[13px] font-extrabold text-[var(--fc-ui-text)] truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] font-medium text-[var(--fc-ui-muted)]">
                      {item.subtitle} · {item.timestamp}
                    </div>
                  </div>
                  {item.badge ? (
                    <span
                      className="text-[11px] font-semibold text-[var(--fc-ui-muted)] text-right"
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </div>
                {item.note ? (
                  <p className="text-xs text-[var(--fc-ui-text)] line-clamp-3 leading-relaxed font-medium border-s-2 border-[var(--fc-study-primary)] ps-2">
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
              <div className="pt-2 border-t border-[var(--fc-ui-divider)] space-y-2">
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
                        className="py-2 border-t border-[var(--fc-ui-divider)] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-fc-text truncate">
                            {item.title}
                          </div>
                          <div className="text-[10px] text-fc-muted truncate">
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
      </SpotlightCard>

      <StudentProgressPeriods
        cohort={progressCohort}
        today={today}
        speedBars={speedBars}
        activeTracks={activeTracks}
        onOpenUnifiedProgress={onOpenUnifiedProgress}
      />
    </aside>
  );
};
