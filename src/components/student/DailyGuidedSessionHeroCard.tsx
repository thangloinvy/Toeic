import { ArrowRight, Clock, Layers, RotateCcw } from 'lucide-react';
import { recommendTask, type StudyBudget } from '../../utils/coaching';
import type { DailyGuidedSessionPlan } from '../../utils/dailySessionPlanner';
import type { UnifiedStudentTask } from '../../utils/studentUnifiedTasks';

interface Props {
  plan: DailyGuidedSessionPlan;
  tasks: UnifiedStudentTask[];
  onStartSession: () => void;
  onViewTodaySummary: () => void;
  onBudget: (minutes: StudyBudget) => void;
  onOpen: (task: UnifiedStudentTask) => void;
  onExtra: () => void;
  hasDraft: (code:string) => boolean;
  weakPart?: number;
  ready: boolean;
  loading: boolean;
  onRefresh: () => void;
}

export function DailyGuidedSessionHeroCard({ plan, tasks, onStartSession, onViewTodaySummary,
  onBudget, onOpen, onExtra, hasDraft, weakPart, ready, loading, onRefresh }: Props) {
  const { task, reason, resume, due } = recommendTask(tasks, plan.budget, hasDraft, weakPart);
  const done = plan.completedTodayTotal;
  const total = done + plan.remainingTodayTotal;
  const level = { guided: 'Có gợi ý', standard: 'Cơ bản', stretch: 'Tự nhớ từ' }[plan.level];
  const available = plan.stages.filter(s => s.remainingCount > 0);
  const minutes = task?.estimatedMinutes ?? task?.timeLimitMinutes;
  const guided = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1 basis-52">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <Layers className="size-4" /> Ôn tập · {level} · {done}/{total} mục
        </h2>
        <p className="text-xs mt-1 leading-5">{available.map(s => s.shortLabel + ' × ' + s.remainingCount).join(' · ')}</p>
        <progress className="w-full h-1.5 accent-violet-500" aria-label="Tiến độ ôn tập" max={Math.max(1,total)} value={done} />
      </div>
      <button type="button" data-testid="start-daily-guided-session-btn" onClick={onStartSession}
        className="min-h-11 px-4 rounded-xl font-bold text-sm bg-amber-300 text-slate-950 hover:bg-amber-200">
        {done ? 'Tiếp tục ôn' : 'Bắt đầu ôn'} · ~{plan.estimatedTotalMinutes} phút
      </button>
    </div>
  );
  return <section data-testid="daily-guided-session-hero" className="space-y-3">
    {task && <div className="rounded-[22px] bg-gradient-to-br from-[#201d43] to-[#393083] px-5 py-5 sm:px-7 text-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-violet-100">
        <span>{reason}{due > 0 ? ' · ' + due + ' bài đến hạn hôm nay' : ''}</span>
        {minutes && <span className="flex items-center gap-1"><Clock className="size-4"/>{minutes} phút</span>}
      </div>
      <div className="flex flex-col sm:flex-row sm:items-end gap-4 justify-between mt-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-tight break-words">{task.title}</h2>
          <p className="mt-1 text-sm text-violet-100">{task.subtitle}</p>
          {task.teacherNote && <p className="text-sm mt-2 text-amber-100 line-clamp-2">{task.teacherNote}</p>}
        </div>
        <button type="button" data-testid="recommended-task" onClick={() => onOpen(task)}
          className="inline-flex min-h-12 items-center justify-center gap-2 px-5 rounded-xl bg-amber-300 text-slate-950 font-bold hover:bg-amber-200 shrink-0 text-sm">
          {resume ? 'Tiếp tục làm bài' : task.kind === 'exam' && task.status === 'not_started' ? 'Bắt đầu làm ngay' : task.actionLabel}
          <ArrowRight className="size-4"/>
        </button>
      </div>
    </div>}
    <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3 text-slate-900 space-y-2">
      {!plan.persisted.selection && (task || plan.remainingTodayTotal > 0) &&
        <div className="flex items-center justify-between gap-2 flex-wrap text-xs font-medium">
          <span>Thời gian em có</span>
          <div className="flex gap-1">{([5,10,15] as const).map(min =>
            <button key={min} type="button" aria-pressed={plan.budget === min} onClick={() => onBudget(min)}
              className="rounded-xl px-3 min-h-11 font-bold bg-slate-50 aria-pressed:bg-violet-100 aria-pressed:text-violet-800">{min} phút</button>)}</div>
        </div>}
      {!ready ? <div className="text-sm" role="status">{loading ? 'Đang cập nhật lịch ôn…' :
        <button className="text-amber-800 underline min-h-11" onClick={onRefresh}>Chưa tải đủ dữ liệu ôn tập · Thử lại</button>}</div> :
        !plan.isAllClearToday ? guided :
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          {plan.hasCompletedSessionToday ?
            <button onClick={onViewTodaySummary} className="text-emerald-800 font-bold min-h-11">Đã ôn {done} mục · Xem tổng kết</button> :
            <span className="text-slate-600">Chưa có mục đến hạn ôn trong phiên này.</span>}
          {plan.stage1.totalDueCount > 0 && <button className="text-violet-800 font-semibold inline-flex gap-2 items-center min-h-11"
            onClick={onExtra}><RotateCcw className="size-4"/>Học thêm · {plan.stage1.totalDueCount} từ</button>}
        </div>}
    </div>
  </section>;
}
