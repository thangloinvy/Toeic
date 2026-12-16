import { ArrowRight, RotateCcw } from 'lucide-react';
import type { recommendTask, StudyBudget } from '../../utils/coaching';
import type { DailyGuidedSessionPlan } from '../../utils/dailySessionPlanner';
import type { UnifiedStudentTask } from '../../utils/studentUnifiedTasks';
import { ReadingBookCover } from '../reading/ReadingBookCover';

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
  const heroReadingCover =
    task?.kind === 'reading' ? task.readingProgress : undefined;
  const displayReview = !ready || canReview || Boolean(task && !plan.persisted.selection) ||
    plan.hasCompletedSessionToday || plan.stage1.totalDueCount > 0;

  return (
    <section data-testid="daily-guided-session-hero" className="today-focus">
      <div className={`today-masthead${heroReadingCover ? ' today-masthead--with-cover' : ''}`}>
        {heroReadingCover ? (
          <ReadingBookCover
            title={primary?.title || task?.title || 'Đọc mở rộng'}
            coverUrl={heroReadingCover.coverUrl}
            level={heroReadingCover.level}
            size="hero"
            completedBadge={task?.status === 'completed'}
            onClick={primary?.onOpen}
            className="ring-1 ring-white/25 shadow-[0_14px_32px_-8px_rgba(0,0,0,0.65)]"
          />
        ) : null}
        <div>
          <div className="today-masthead-kicker">
            <h2>Việc tiếp theo</h2>
            {primary && <span>{resume ? 'Đang làm dở' : task?.status === 'needs_redo' ? 'Cần sửa lại'
              : heroReadingCover?.level ? heroReadingCover.level : task ? 'Bài tập' : 'Luyện tập'}</span>}
          </div>
          {primary ? (
            <>
              <p className="today-masthead-title">{primary.title}</p>
              {'detail' in primary && (
                <p className="today-masthead-detail">
                  {heroReadingCover
                    ? `${primary.detail} · Đã xong ${heroReadingCover.completed}/${heroReadingCover.total} mục`
                    : primary.detail}
                </p>
              )}
            </>
          ) : (
            <p className="today-masthead-detail" role="status">{loading ? 'Đang tìm bài phù hợp…'
              : !ready ? 'Chưa đủ dữ liệu để gợi ý bài tiếp theo.'
                : 'Hôm nay em chưa có bài được giao hay mục đến hạn để ôn.'}</p>
          )}
        </div>
        {primary && (
          <button type="button" data-testid="recommended-task" onClick={primary.onOpen}
            data-variant="accent" className="atelier-button today-main-action">
            {primary.label}<ArrowRight className="size-4 shrink-0" aria-hidden="true" />
          </button>
        )}
      </div>

      {displayReview && (
        <div className="today-review">
          {!plan.persisted.selection && (task || canReview) &&
            <div className="today-review-time">
              <span>Thời gian em có</span>
              <div className="flex gap-1">{([5, 10, 15] as const).map(min =>
                <button key={min} type="button" aria-pressed={plan.budget === min} onClick={() => onBudget(min)}
                  className="today-study-budget">
                  {min} phút
                </button>)}</div>
            </div>}
          {!ready ? <div className="text-sm" role="status">{loading ? 'Đang cập nhật lịch ôn…' :
            <button type="button" className="min-h-11 text-[var(--atelier-caution)] underline" onClick={onRefresh}>Chưa tải đủ dữ liệu ôn tập · Thử lại</button>}</div> :
            canReview ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1 basis-40">
                  <div className="text-sm font-semibold">Tiến độ ôn tập · {done}/{total} mục</div>
                  <progress className="atelier-progress h-1.5 w-full" aria-label="Tiến độ ôn tập" max={Math.max(1, total)} value={done} />
                </div>
                {task && <button type="button" data-testid="start-daily-guided-session-btn" onClick={onStartSession}
                  className="today-text-action">
                  {reviewLabel} · Khoảng {plan.estimatedTotalMinutes} phút
                </button>}
              </div>
            ) : (plan.hasCompletedSessionToday || plan.stage1.totalDueCount > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                {plan.hasCompletedSessionToday &&
                  <button type="button" onClick={onViewTodaySummary} className="min-h-11 font-bold text-[var(--atelier-success)]">Đã ôn {done} mục · Xem tổng kết</button>}
                {plan.stage1.totalDueCount > 0 && <button type="button" onClick={onExtra}
                  className="inline-flex min-h-11 items-center gap-2 font-semibold text-[var(--atelier-action)]">
                  <RotateCcw className="size-4" aria-hidden="true" /> Học thêm · {plan.stage1.totalDueCount} từ
                </button>}
              </div>
            )}
        </div>
      )}
    </section>
  );
}
