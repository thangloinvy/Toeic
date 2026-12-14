import { ArrowRight, Layers, RotateCcw } from 'lucide-react';
import type { recommendTask, StudyBudget } from '../../utils/coaching';
import type { DailyGuidedSessionPlan } from '../../utils/dailySessionPlanner';
import type { UnifiedStudentTask } from '../../utils/studentUnifiedTasks';

interface Props {
  plan: DailyGuidedSessionPlan;
  recommendation: ReturnType<typeof recommendTask>;
  fallbackPractice: { title: string; label: string; onOpen: () => void } | null;
  onStartSession: () => void;
  onViewTodaySummary: () => void;
  onBudget: (minutes: StudyBudget) => void;
  onOpen: (task: UnifiedStudentTask) => void;
  onExtra: () => void;
  ready: boolean;
  loading: boolean;
  onRefresh: () => void;
}

export function DailyGuidedSessionHeroCard({ plan, recommendation, fallbackPractice, onStartSession,
  onViewTodaySummary, onBudget, onOpen, onExtra, ready, loading, onRefresh }: Props) {
  const { task, reason, resume } = recommendation;
  const canReview = ready && !plan.isAllClearToday;
  const reviewLabel = plan.completedTodayTotal ? 'Tiếp tục ôn' : 'Bắt đầu ôn';
  const primary = task ? {
    title: task.title,
    detail: task.teacherNote || (resume ? reason : task.subtitle),
    label: resume ? 'Tiếp tục làm bài' : task.kind === 'exam' && task.status === 'not_started'
      ? 'Bắt đầu làm ngay' : task.actionLabel,
    onOpen: () => onOpen(task),
  } : canReview ? {
    title: 'Ôn tập ngắn',
    detail: `Khoảng ${plan.estimatedTotalMinutes} phút`,
    label: reviewLabel,
    onOpen: onStartSession,
  } : fallbackPractice;
  const done = plan.completedTodayTotal;
  const total = done + plan.remainingTodayTotal;
  const displayReview = !ready || canReview || Boolean(task) ||
    plan.hasCompletedSessionToday || plan.stage1.totalDueCount > 0;

  return (
    <section data-testid="daily-guided-session-hero" className="space-y-3">
      <div className="rounded-[22px] bg-gradient-to-br from-[#201d43] to-[#393083] px-5 py-5 sm:px-7 text-white shadow-sm">
        <h2 className="text-xs font-semibold text-violet-100">Việc tiếp theo</h2>
        {primary ? (
          <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <p className="text-xl font-bold tracking-tight break-words">{primary.title}</p>
              {'detail' in primary && <p className="mt-1 text-sm text-violet-100 line-clamp-2 break-words">{primary.detail}</p>}
            </div>
            <button type="button" data-testid="recommended-task" onClick={primary.onOpen}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-amber-300 px-5 text-sm font-bold text-slate-950 hover:bg-amber-200 sm:shrink-0">
              {primary.label}<ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <p className="mt-2 text-sm text-violet-100">{loading ? 'Đang tìm bài phù hợp…'
            : !ready ? 'Chưa đủ dữ liệu để gợi ý bài tiếp theo.'
              : 'Hôm nay em chưa có bài được giao hay mục đến hạn để ôn.'}</p>
        )}
      </div>

      {displayReview && (
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-slate-900">
          {!plan.persisted.selection && (task || canReview) &&
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
              <span>Thời gian em có</span>
              <div className="flex gap-1">{([5, 10, 15] as const).map(min =>
                <button key={min} type="button" aria-pressed={plan.budget === min} onClick={() => onBudget(min)}
                  className="min-h-11 rounded-xl bg-slate-50 px-3 font-bold aria-pressed:bg-violet-100 aria-pressed:text-violet-800">
                  {min} phút
                </button>)}</div>
            </div>}
          {!ready ? <div className="text-sm" role="status">{loading ? 'Đang cập nhật lịch ôn…' :
            <button type="button" className="min-h-11 text-amber-800 underline" onClick={onRefresh}>Chưa tải đủ dữ liệu ôn tập · Thử lại</button>}</div> :
            canReview ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1 basis-40">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Layers className="size-4" aria-hidden="true" /> Tiến độ ôn tập · {done}/{total} mục
                  </div>
                  <progress className="h-1.5 w-full accent-violet-500" aria-label="Tiến độ ôn tập" max={Math.max(1, total)} value={done} />
                </div>
                {task && <button type="button" data-testid="start-daily-guided-session-btn" onClick={onStartSession}
                  className="min-h-11 rounded-xl border border-violet-200 px-4 text-sm font-semibold text-violet-800 hover:bg-violet-50">
                  {reviewLabel} · Khoảng {plan.estimatedTotalMinutes} phút
                </button>}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                {plan.hasCompletedSessionToday &&
                  <button type="button" onClick={onViewTodaySummary} className="min-h-11 font-bold text-emerald-800">Đã ôn {done} mục · Xem tổng kết</button>}
                {plan.stage1.totalDueCount > 0 && <button type="button" onClick={onExtra}
                  className="inline-flex min-h-11 items-center gap-2 font-semibold text-violet-800">
                  <RotateCcw className="size-4" aria-hidden="true" /> Học thêm · {plan.stage1.totalDueCount} từ
                </button>}
                {!plan.hasCompletedSessionToday && plan.stage1.totalDueCount === 0 && task &&
                  <span className="text-slate-700">Chưa có mục đến hạn ôn.</span>}
              </div>
            )}
        </div>
      )}
    </section>
  );
}
