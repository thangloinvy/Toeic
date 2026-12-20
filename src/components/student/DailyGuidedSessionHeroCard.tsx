import { ArrowRight, ArrowUpRight, PenTool, RotateCcw } from 'lucide-react';
import type { recommendTask, StudyBudget } from '../../utils/coaching';
import type { DailyGuidedSessionPlan } from '../../utils/dailySessionPlanner';
import type { UnifiedStudentTask } from '../../utils/studentUnifiedTasks';
import { ReadingBookCover } from '../reading/ReadingBookCover';
import { BookmarkRibbon } from '../ui/BookmarkRibbon';
import { Progress } from '../ui/progress';
import { TRACK_META } from '../../types';
import todaySunArt from './art/sun.webp';

interface Props {
  studentFirstName: string;
  dateLabel: string;
  onShowAssignments: () => void;
  plan: DailyGuidedSessionPlan;
  recommendation: ReturnType<typeof recommendTask>;
  fallbackPractice: { title: string; label: string; onOpen: () => void } | null;
  onStartSession: () => void;
  onViewTodaySummary: () => void;
  onBudget: (minutes: StudyBudget) => void;
  onOpen: (task: UnifiedStudentTask) => void;
  onExtra: () => void;
  ready: boolean;
  submittedCount: number;
  assignedCount: number;
  recentSubmission?: { label: string; status: string; reviewTime: string; onReview?: () => void };
  latestUnreadFeedback?: { title: string; preview: string; onOpen: () => void } | null;
  loading: boolean;
  onRefresh: () => void;
}

export function DailyGuidedSessionHeroCard({ studentFirstName, dateLabel, onShowAssignments, plan, recommendation, fallbackPractice, onStartSession,
  onViewTodaySummary, onBudget, onOpen, onExtra, ready, loading, onRefresh,
  submittedCount, assignedCount, recentSubmission, latestUnreadFeedback }: Props) {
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
  const reviewPct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const heroReadingCover =
    task?.kind === 'reading' ? task.readingProgress : undefined;
  const displayReview = !ready || canReview || Boolean(task && !plan.persisted.selection) ||
    plan.hasCompletedSessionToday || plan.stage1.totalDueCount > 0;

  return (
    <section data-testid="daily-guided-session-hero" className="today-focus">
      <div className="today-masthead">
        <div className="today-hero-copy">
          <p className="today-hero-date">
            {dateLabel} · Chào {studentFirstName || 'em'}
          </p>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-[var(--atelier-muted)]" role="status" aria-live="polite" aria-atomic="true">
            {recentSubmission && <>
              <span className="font-semibold text-[var(--atelier-success)]">Đã nộp {recentSubmission.label}</span>
              {recentSubmission.status && <span>· {recentSubmission.status}</span>}
              {recentSubmission.onReview && <>
                <span aria-hidden="true">·</span>
                <button type="button" onClick={recentSubmission.onReview}
                  className="min-h-8 font-semibold text-[var(--atelier-accent)] underline underline-offset-4"
                  aria-label={`Xem lại ${recentSubmission.label}`}>Xem lại</button>
              </>}
              {recentSubmission.reviewTime && <span>· Ôn tiếp lúc {recentSubmission.reviewTime}</span>}
            </>}
            {assignedCount > 0 && <span className={recentSubmission ? 'basis-full' : ''}>Bài đã nộp: {submittedCount}/{assignedCount}</span>}
          </div>
          {(resume || heroReadingCover?.nextSectionTitle) && (
            <div className="mt-3">
              <BookmarkRibbon
                context="reading"
                label={
                  heroReadingCover?.nextSectionTitle
                    ? `Đang dừng · ${heroReadingCover.nextSectionTitle}`
                    : 'Đang làm dở · Mở lại đúng chỗ đang học'
                }
              />
            </div>
          )}
          <div className="today-masthead-kicker">
            <span>Việc tiếp theo</span>
            {task && <span>{TRACK_META[task.track]?.shortLabel}</span>}
            {resume && <span>Đang làm dở</span>}
            {task?.status === 'needs_redo' && <span>Cần sửa lại</span>}
          </div>
          <div className={heroReadingCover ? 'today-hero-recommendation today-hero-recommendation--book' : 'today-hero-recommendation'}>
            {heroReadingCover && (
              <ReadingBookCover
                title={task?.title ?? 'Đọc mở rộng'}
                coverUrl={heroReadingCover.coverUrl}
                level={heroReadingCover.level}
                size="card"
                hasRibbon={Boolean(resume || heroReadingCover.nextSectionTitle)}
                onClick={primary?.onOpen}
              />
            )}
            <div>
              {primary ? (
                <>
                  <h1 className="today-masthead-title">{primary.title}</h1>
                  {'detail' in primary && (
                    <p className="today-masthead-detail">
                      {heroReadingCover?.nextSectionTitle
                        ? `Tiếp theo: ${heroReadingCover.nextSectionTitle}`
                        : primary.detail}
                    </p>
                  )}
                </>
              ) : (
                <h1 className="today-masthead-title" role="status">{loading ? 'Đang tìm bài phù hợp…'
                  : !ready ? 'Chưa đủ dữ liệu'
                    : 'Hôm nay em đã xong'}</h1>
              )}
            </div>
          </div>
          <div className="today-hero-actions">
            {primary && (
              <button type="button" data-testid="recommended-task" onClick={primary.onOpen}
                className="today-main-action">
                {primary.label}<ArrowRight className="size-4 shrink-0" aria-hidden="true" />
              </button>
            )}
            <button className="today-text-action" type="button" onClick={onShowAssignments}>
              Đến Bài tập của em <ArrowUpRight className="size-4" aria-hidden="true" />
            </button>
          </div>
          {latestUnreadFeedback && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--atelier-border-indigo-soft)] border-l-4 border-l-[var(--atelier-accent)] bg-[var(--atelier-action-soft)] px-4 py-3">
              <div className="flex min-w-0 items-start gap-2.5">
                <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-white text-[var(--atelier-accent)] border border-[var(--atelier-border-indigo-soft)]">
                  <PenTool className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#3730A3] truncate">{latestUnreadFeedback.title}</p>
                  {latestUnreadFeedback.preview && (
                    <p className="text-xs sm:text-sm text-[var(--atelier-muted)] line-clamp-1">{latestUnreadFeedback.preview}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={latestUnreadFeedback.onOpen}
                className="min-h-9 shrink-0 rounded-lg border border-[var(--atelier-border-indigo-soft)] bg-white px-3.5 text-xs sm:text-sm font-semibold text-[#3730A3] hover:bg-indigo-50 transition-colors"
              >
                Mở góp ý
              </button>
            </div>
          )}
          {displayReview && (
            <details className="today-secondary-practice today-review-details" open={!task ? true : undefined}>
              <summary>{canReview ? `Mục ôn hôm nay · ${done}/${total}` : 'Mục ôn hôm nay'}</summary>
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
                    <div className="min-w-0 flex-1 basis-40 space-y-1.5">
                      <div className="flex items-center justify-between text-xs sm:text-sm font-semibold text-[var(--atelier-ink)]">
                        <span>Mục ôn hôm nay · {done}/{total}</span>
                        <span className="tabular-nums text-[var(--atelier-accent)] font-bold">{reviewPct}%</span>
                      </div>
                      <Progress
                        value={reviewPct}
                        aria-label="Mục ôn hôm nay"
                        className="h-2 bg-[var(--atelier-inset)] [&_[data-slot=progress-indicator]]:bg-[var(--atelier-success)]"
                      />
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
            </details>
          )}
        </div>
        <img src={todaySunArt} className="today-hero-art" alt="" width={720} height={501}
          decoding="async" fetchPriority="high" />
      </div>
    </section>
  );
}
