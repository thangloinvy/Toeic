import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flag,
  Map as MapIcon,
  Target,
} from 'lucide-react';
import type { ProgressCalculationResult } from '../../types';
import { MilestoneRoadmapCard } from '../MilestoneRoadmapCard';

interface CompactJourneyBarProps {
  progressResult: ProgressCalculationResult | null;
  goalTargetLabel: string;
  completedTasksCount: number;
  totalTasksCount: number;
  cumulativeAccuracyPct: number | null;
  isPreviewMode?: boolean;
  onNavigateAction?: (target: string) => void;
}

export const CompactJourneyBar: React.FC<CompactJourneyBarProps> = ({
  progressResult,
  goalTargetLabel,
  completedTasksCount,
  totalTasksCount,
  cumulativeAccuracyPct,
  isPreviewMode = false,
  onNavigateAction,
}) => {
  const [expanded, setExpanded] = useState(false);

  const taskPct =
    totalTasksCount > 0
      ? Math.min(100, Math.max(0, Math.round((completedTasksCount / totalTasksCount) * 100)))
      : 0;

  const currentStationText = progressResult
    ? `${progressResult.currentMilestone.id}: ${progressResult.currentMilestone.title
        .replace(/^Mốc\s*\d+\s*·\s*/i, '')
        .replace(/^M\d+\s*·\s*/i, '')}`
    : completedTasksCount > 0
      ? 'Đang vào nhịp luyện tập'
      : 'Khởi động lộ trình';

  const progressBarPct = Math.min(
    100,
    Math.max(4, progressResult ? Math.round(progressResult.totalPercent) : taskPct)
  );

  return (
    <section
      data-testid="compact-journey-bar"
      className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_2px_10px_-4px_rgba(22,21,27,0.06)] overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-3 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3 min-h-[68px]">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 min-w-0 flex-1">
          {/* Item 1: Đích đến */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="w-8 h-8 rounded-xl bg-violet-50 border border-violet-200/80 text-violet-700 inline-flex items-center justify-center shrink-0">
              <Target className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="leading-tight">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Đích đến
              </div>
              <div className="text-sm font-extrabold text-[#16151B] tabular-nums">
                {goalTargetLabel}
              </div>
            </div>
          </div>

          <div className="hidden sm:block h-7 w-px bg-slate-200 shrink-0" />

          {/* Item 2: Chặng hiện tại */}
          <div className="flex items-center gap-2 min-w-0">
            <Flag className="w-3.5 h-3.5 text-indigo-600 shrink-0" aria-hidden="true" />
            <div className="leading-tight min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Chặng hiện tại
              </div>
              <div className="text-xs sm:text-sm font-bold text-slate-800 truncate">
                {currentStationText}
              </div>
            </div>
          </div>

          <div className="hidden md:block h-7 w-px bg-slate-200 shrink-0" />

          {/* Item 3: Tiến độ bài giao */}
          <div className="flex items-center gap-2 shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
            <div className="leading-tight">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Tiến độ bài giao
              </div>
              <div className="text-xs sm:text-sm font-extrabold text-slate-900 tabular-nums">
                {completedTasksCount}/{totalTasksCount} bài · {taskPct}%
              </div>
            </div>
          </div>

          {cumulativeAccuracyPct !== null ? (
            <>
              <div className="hidden xl:block h-7 w-px bg-slate-200 shrink-0" />
              {/* Item 4: Chính xác tích lũy */}
              <div className="leading-tight shrink-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Chính xác tích lũy
                </div>
                <div className="text-xs sm:text-sm font-extrabold text-violet-700 tabular-nums">
                  {cumulativeAccuracyPct}%
                </div>
              </div>
            </>
          ) : null}
        </div>

        {progressResult ? (
          <button
            type="button"
            data-testid="compact-journey-toggle"
            onClick={() => setExpanded((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl text-xs font-bold border transition-colors shrink-0 ${
              expanded
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-slate-50 hover:bg-indigo-50 text-slate-800 hover:text-indigo-800 border-slate-200 hover:border-indigo-200'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{expanded ? 'Thu gọn lộ trình' : 'Xem bản đồ lộ trình'}</span>
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>

      {/* Slim bottom progress hairline */}
      <div className="h-1 w-full bg-slate-100">
        <div
          className="h-full bg-gradient-to-r from-violet-500 via-indigo-500 to-emerald-500 transition-all duration-500"
          style={{ width: `${progressBarPct}%` }}
        />
      </div>

      {expanded && progressResult ? (
        <div className="p-4 sm:p-5 bg-slate-50/70 border-t border-slate-200">
          <MilestoneRoadmapCard
            result={progressResult}
            viewerRole="student"
            isPreviewMode={isPreviewMode}
            completedTasksCount={completedTasksCount}
            onNavigateAction={onNavigateAction}
          />
        </div>
      ) : null}
    </section>
  );
};
