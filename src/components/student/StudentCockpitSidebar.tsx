import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  MessageSquareText,
} from 'lucide-react';
import type { LucianBentoMiniBar, LucianTimelineItem } from '../ui/lucian';
import type { StudentProgressCohort } from '../../utils/studentProgressPeriods';
import type { StudentTrackId } from '../../types';
import { StudentProgressPeriods } from './StudentProgressPeriods';

interface StudentCockpitSidebarProps {
  progressCohort: StudentProgressCohort | null;
  today: string;
  activeTracks?: readonly StudentTrackId[];
  speedBars?: readonly LucianBentoMiniBar[];
  feedbackItems: readonly LucianTimelineItem<'all' | 'redo' | 'exam' | 'writing' | 'speaking'>[];
  collapsedAutoGradedItems?: readonly LucianTimelineItem<'all' | 'redo' | 'exam' | 'writing' | 'speaking'>[];
  unreadFeedbackCount?: number;
}

export const StudentCockpitSidebar: React.FC<StudentCockpitSidebarProps> = ({
  progressCohort,
  today,
  activeTracks,
  speedBars = [],
  feedbackItems,
  collapsedAutoGradedItems = [],
  unreadFeedbackCount = 0,
}) => {
  const [showAllFeedback, setShowAllFeedback] = useState(false);
  const [showCollapsedAuto, setShowCollapsedAuto] = useState(false);

  const visibleFeedback = showAllFeedback
    ? feedbackItems.slice(0, 8)
    : feedbackItems.slice(0, 3);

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

      <StudentProgressPeriods cohort={progressCohort} today={today} speedBars={speedBars} activeTracks={activeTracks} />
    </aside>
  );
};
