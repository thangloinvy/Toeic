import { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  PenTool,
  RotateCcw,
} from 'lucide-react';
import type { recommendTask, StudyBudget } from '../../utils/coaching';
import type { DailyGuidedSessionPlan } from '../../utils/dailySessionPlanner';
import type { UnifiedStudentTask } from '../../utils/studentUnifiedTasks';
import type { StorySceneLayers } from '../../types/reading';
import { BookmarkRibbon } from '../ui/BookmarkRibbon';
import { Progress } from '../ui/progress';
import { StoryScene } from './StoryScene';
import { useResumeCtaRipple } from './useResumeCtaRipple';
import todaySunArt from './art/sun.webp';

export interface ActiveShelfBookScene {
  bookId: string;
  title: string;
  author?: string | null;
  level?: string | null;
  coverUrl?: string | null;
  storySceneUrl?: string | null;
  storySceneLayers?: StorySceneLayers | null;
  completedSections: number;
  totalSections: number;
  nextSectionTitle?: string | null;
}

interface Props {
  studentFirstName: string;
  dateLabel: string;
  onShowAssignments: () => void;
  onOpenReading?: () => void;
  plan: DailyGuidedSessionPlan;
  recommendation: ReturnType<typeof recommendTask>;
  fallbackPractice: { title: string; label: string; onOpen: () => void } | null;
  activeShelfBook?: ActiveShelfBookScene | null;
  dueVocabCount?: number;
  onOpenVocab?: () => void;
  secondaryTask?: { title: string; subtitle: string; onOpen: () => void } | null;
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

const GENERIC_TASK_TITLE_RE =
  /^(core|main|task|assignment|homework|lesson|unit|part|section|chapter|chương|bài|bài tập|reading|writing|listening|speaking|vocab|vocabulary)\s*[-:#]?\s*\d*$/i;

function resolveFriendlyTaskTitle(
  rawTitle?: string | null,
  ...fallbacks: Array<string | null | undefined>
): string {
  const title = (rawTitle ?? '').trim();
  const isGeneric = !title || title.length <= 5 || GENERIC_TASK_TITLE_RE.test(title);
  if (!isGeneric) return title;
  for (const fb of fallbacks) {
    const clean = (fb ?? '').split(/\n/)[0]?.trim() ?? '';
    if (!clean) continue;
    const candidate = clean.split(' · ')[0]?.trim() || clean;
    if (candidate.length > 5 && !GENERIC_TASK_TITLE_RE.test(candidate)) {
      return clean.length <= 46 ? clean : candidate;
    }
  }
  return title || 'Hoạt động tiếp theo';
}

export function DailyGuidedSessionHeroCard({
  studentFirstName,
  onShowAssignments,
  onOpenReading,
  plan,
  recommendation,
  fallbackPractice,
  activeShelfBook,
  dueVocabCount = 0,
  onOpenVocab,
  secondaryTask,
  onStartSession,
  onViewTodaySummary,
  onBudget,
  onOpen,
  onExtra,
  ready,
  loading,
  onRefresh,
  submittedCount,
  assignedCount,
  recentSubmission,
  latestUnreadFeedback,
}: Props) {
  const [noticeCollapsed, setNoticeCollapsed] = useState(false);

  const { task, reason, resume } = recommendation;
  const resumeCtaRef = useResumeCtaRipple(resume ? task?.id ?? null : null);
  const canReview = ready && !plan.isAllClearToday;
  const reviewLabel = plan.completedTodayTotal ? 'Tiếp tục ôn' : 'Bắt đầu ôn';
  const heroReadingCover = task?.kind === 'reading' ? task.readingProgress : undefined;
  const friendlyHeroTitle = task
    ? resolveFriendlyTaskTitle(
        task.title,
        heroReadingCover?.nextSectionTitle,
        task.subtitle,
        task.teacherNote
      )
    : '';
  const friendlySecondaryTitle = secondaryTask
    ? resolveFriendlyTaskTitle(secondaryTask.title, secondaryTask.subtitle)
    : '';
  const primary = task
    ? {
        title: friendlyHeroTitle,
        detail: task.teacherNote || (resume ? reason : task.subtitle),
        label: resume
          ? 'Tiếp tục làm bài'
          : task.kind === 'exam' && task.status === 'not_started'
            ? 'Bắt đầu làm ngay'
            : task.actionLabel,
        onOpen: () => onOpen(task),
      }
    : canReview
      ? {
          title: 'Ôn tập ngắn',
          detail: `Khoảng ${plan.estimatedTotalMinutes} phút`,
          label: reviewLabel,
          onOpen: onStartSession,
        }
      : fallbackPractice;

  const done = plan.completedTodayTotal;
  const total = done + plan.remainingTodayTotal;
  const reviewPct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const sceneBook = heroReadingCover
    ? {
        title: task?.title ?? activeShelfBook?.title ?? null,
        author: heroReadingCover.author ?? activeShelfBook?.author ?? null,
        level: heroReadingCover.level ?? activeShelfBook?.level ?? null,
        coverUrl: heroReadingCover.coverUrl ?? null,
        storySceneUrl: heroReadingCover.storySceneUrl ?? null,
        storySceneLayers: heroReadingCover.storySceneLayers ?? null,
      }
    : activeShelfBook
      ? {
          title: activeShelfBook.title,
          author: activeShelfBook.author ?? null,
          level: activeShelfBook.level ?? null,
          coverUrl: activeShelfBook.coverUrl ?? null,
          storySceneUrl: activeShelfBook.storySceneUrl ?? null,
          storySceneLayers: activeShelfBook.storySceneLayers ?? null,
        }
      : null;

  const displayReview =
    !ready ||
    canReview ||
    Boolean(task && !plan.persisted.selection) ||
    plan.hasCompletedSessionToday ||
    plan.stage1.totalDueCount > 0;

  const vocabDone = ready && dueVocabCount === 0 && !loading;
  const secondaryStepTitle = latestUnreadFeedback
    ? 'Góp ý từ thầy/cô'
    : secondaryTask
      ? friendlySecondaryTitle
      : activeShelfBook && !heroReadingCover
        ? activeShelfBook.title
        : 'Bài tập của em';
  const secondaryStepMeta = latestUnreadFeedback
    ? latestUnreadFeedback.title
    : secondaryTask
      ? secondaryTask.subtitle
      : activeShelfBook && !heroReadingCover
        ? `${activeShelfBook.completedSections}/${activeShelfBook.totalSections} mục`
        : `${assignedCount} bài được giao`;
  const onSecondaryStep = latestUnreadFeedback
    ? latestUnreadFeedback.onOpen
    : secondaryTask
      ? secondaryTask.onOpen
      : onShowAssignments;

  const readingProgressLabel = heroReadingCover?.nextSectionTitle
    ? (() => {
        const title = heroReadingCover.nextSectionTitle.trim();
        const prefix =
          heroReadingCover.nextSectionIndex &&
          !/^(chương|chapter|mục|phần)\b/i.test(title)
            ? `Mục ${heroReadingCover.nextSectionIndex} · `
            : '';
        return `${prefix}${title} · ${heroReadingCover.completed}/${heroReadingCover.total} mục`;
      })()
    : null;

  const secondaryHeroCta = latestUnreadFeedback
    ? { label: 'Xem góp ý mới', onClick: latestUnreadFeedback.onOpen }
    : resume && heroReadingCover && onOpenReading
      ? { label: 'Mở Tủ sách đọc', onClick: onOpenReading }
      : { label: 'Đến Bài tập của em', onClick: onShowAssignments };

  const showAttentionCard =
    Boolean(latestUnreadFeedback) || Boolean(secondaryTask) || displayReview;

  return (
    <section data-testid="daily-guided-session-hero" className="today-focus">
      <div className="today-explore-stage">
        {/* CENTER CLUSTER — Primary in DOM order for a11y & mobile; visual col 2 on lg+ */}
        <div className="today-center-cluster">
          <div className="today-hero-meta-row">
            <p className="today-hero-date">
              Chào {studentFirstName || 'em'}
            </p>
            {recentSubmission && (
              <div
                className="today-hero-status flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-xs"
                role="status"
                aria-live="polite"
                aria-atomic="true"
              >
                <span className="today-hero-submitted font-semibold">
                  Đã nộp {recentSubmission.label}
                </span>
                {recentSubmission.status && <span>· {recentSubmission.status}</span>}
                {recentSubmission.onReview && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={recentSubmission.onReview}
                      className="today-hero-link inline-flex min-h-[44px] items-center font-semibold underline underline-offset-4"
                      aria-label={`Xem lại ${recentSubmission.label}`}
                    >
                      Xem lại
                    </button>
                  </>
                )}
                {recentSubmission.reviewTime && (
                  <span>· Ôn tiếp lúc {recentSubmission.reviewTime}</span>
                )}
                {assignedCount > 0 && (
                  <span>· Bài đã nộp: {submittedCount}/{assignedCount}</span>
                )}
              </div>
            )}
          </div>

          {/* Dynamic Per-Student StoryScene (16:9 TeacherScene -> FallbackCover -> FallbackTitle) */}
          <StoryScene
            bookTitle={sceneBook?.title}
            author={sceneBook?.author}
            level={sceneBook?.level}
            storySceneUrl={sceneBook?.storySceneUrl}
            storySceneLayers={sceneBook?.storySceneLayers}
            coverUrl={sceneBook?.coverUrl}
            fallbackArtSrc={todaySunArt}
            size="desktop"
          />

          {resume && !heroReadingCover?.nextSectionTitle && (
            <div className="mt-1">
              <BookmarkRibbon
                context="reading"
                className="fc-bookmark-ribbon--explore"
                label="Đang làm dở · Mở lại đúng chỗ đang học"
              />
            </div>
          )}

          {(resume || task?.status === 'needs_redo') && (
            <div className="today-masthead-kicker">
              {resume && <span>Đang làm dở</span>}
              {task?.status === 'needs_redo' && <span>Cần sửa lại</span>}
            </div>
          )}

          {primary ? (
            <>
              <h1 className="today-masthead-title">{primary.title}</h1>
              {('detail' in primary && (primary.detail || readingProgressLabel)) && (
                <p className="today-masthead-detail">
                  {readingProgressLabel ?? primary.detail}
                </p>
              )}
            </>
          ) : (
            <h1 className="today-masthead-title" role="status">
              {loading
                ? 'Đang tìm bài phù hợp…'
                : !ready
                  ? 'Chưa đủ dữ liệu'
                  : 'Hôm nay em đã xong'}
            </h1>
          )}

          <div className="today-hero-actions">
            {primary && (
              <button
                type="button"
                ref={resumeCtaRef}
                data-testid="recommended-task"
                onClick={primary.onOpen}
                className="today-main-action fc-press-btn"
              >
                <span>{primary.label}</span>
                <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
              </button>
            )}
            <button
              className="today-text-action today-hero-secondary"
              type="button"
              onClick={secondaryHeroCta.onClick}
            >
              {secondaryHeroCta.label} <ArrowUpRight className="size-4" aria-hidden="true" />
            </button>
          </div>

          {/* Mobile compact 3-step journey pill (matches Figma v4.1 Mobile 390×844) */}
          <div className="today-mobile-journey lg:hidden" role="group" aria-label="Tóm tắt lộ trình hôm nay">
            <button
              type="button"
              onClick={onOpenVocab ?? onExtra}
              className={vocabDone ? 'is-done' : ''}
            >
              {vocabDone ? 'Ôn từ xong' : `${dueVocabCount} từ cần ôn`}
            </button>
            <button
              type="button"
              onClick={primary?.onOpen ?? onShowAssignments}
              className="is-active"
            >
              {heroReadingCover ? friendlyHeroTitle : activeShelfBook?.title || 'Nhiệm vụ chính'}
            </button>
            <button type="button" onClick={onSecondaryStep}>
              {latestUnreadFeedback ? 'Góp ý mới' : secondaryTask ? 'Tiếp theo' : 'Bài tập'}
            </button>
          </div>
        </div>

        {/* RIGHT CARD — `CẦN CHÚ Ý` (visual col 3 on lg+, DOM order 2 so mobile visible card precedes hidden lg rail) */}
        {showAttentionCard ? (
          <aside className="today-attention-card" aria-label="Cần chú ý hôm nay">
            <div className="today-attention-head">
              <p className="today-rail-kicker">Cần chú ý</p>
              <button
                type="button"
                onClick={() => setNoticeCollapsed((v) => !v)}
                aria-expanded={!noticeCollapsed}
                className="today-attention-toggle"
              >
                <span>{noticeCollapsed ? 'Mở' : 'Thu gọn'}</span>
                {noticeCollapsed ? (
                  <ChevronDown className="size-3.5" aria-hidden="true" />
                ) : (
                  <ChevronUp className="size-3.5" aria-hidden="true" />
                )}
              </button>
            </div>

            {!noticeCollapsed && (
              <div className="today-attention-body">
                {latestUnreadFeedback && (
                  <div className="today-attention-block">
                    <div className="flex items-start gap-2">
                      <PenTool className="size-3.5 mt-0.5 shrink-0 text-[var(--fc-explore-gold)]" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="today-attention-title">{latestUnreadFeedback.title}</p>
                        {latestUnreadFeedback.preview && (
                          <p className="today-attention-desc">{latestUnreadFeedback.preview}</p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={latestUnreadFeedback.onOpen}
                      className="today-attention-link"
                    >
                      Mở góp ý <ArrowRight className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {secondaryTask && (
                  <div className="today-attention-block">
                    <p className="today-attention-title">{friendlySecondaryTitle}</p>
                    {secondaryTask.subtitle && secondaryTask.subtitle !== friendlySecondaryTitle && (
                      <p className="today-attention-desc">{secondaryTask.subtitle}</p>
                    )}
                    <button
                      type="button"
                      onClick={secondaryTask.onOpen}
                      className="today-attention-link"
                    >
                      Mở bài <ArrowRight className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {displayReview && (
                  <details
                    className="today-secondary-practice today-review-details"
                    open={!task && !latestUnreadFeedback && !secondaryTask ? true : undefined}
                  >
                    <summary>
                      {canReview ? `Mục ôn hôm nay · ${done}/${total}` : 'Mục ôn hôm nay'}
                    </summary>
                    <div className="today-review">
                      {!plan.persisted.selection && (task || canReview) && (
                        <div className="today-review-time">
                          <span>Thời gian em có</span>
                          <div className="flex gap-1">
                            {([5, 10, 15] as const).map((min) => (
                              <button
                                key={min}
                                type="button"
                                aria-pressed={plan.budget === min}
                                onClick={() => onBudget(min)}
                                className="today-study-budget"
                              >
                                {min} phút
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {!ready ? (
                        <div className="text-xs" role="status">
                          {loading ? (
                            'Đang cập nhật lịch ôn…'
                          ) : (
                            <button
                              type="button"
                              className="today-hero-link min-h-9 underline"
                              onClick={onRefresh}
                            >
                              Chưa tải đủ dữ liệu ôn tập · Thử lại
                            </button>
                          )}
                        </div>
                      ) : canReview ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <span className="today-review-label">
                              Mục ôn hôm nay · {done}/{total}
                            </span>
                            <span className="today-review-pct tabular-nums font-bold">
                              {reviewPct}%
                            </span>
                          </div>
                          <Progress
                            value={reviewPct}
                            aria-label="Mục ôn hôm nay"
                            className="h-1.5 bg-white/15 [&_[data-slot=progress-indicator]]:bg-[var(--fc-explore-done)]"
                          />
                          {task && (
                            <button
                              type="button"
                              data-testid="start-daily-guided-session-btn"
                              onClick={onStartSession}
                              className="today-attention-link"
                            >
                              {reviewLabel} · ~{plan.estimatedTotalMinutes} phút
                              <ArrowRight className="size-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ) : (
                        (plan.hasCompletedSessionToday || plan.stage1.totalDueCount > 0) && (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                            {plan.hasCompletedSessionToday && (
                              <button
                                type="button"
                                onClick={onViewTodaySummary}
                                className="today-hero-submitted min-h-9 font-bold"
                              >
                                Đã ôn {done} mục · Xem tổng kết
                              </button>
                            )}
                            {plan.stage1.totalDueCount > 0 && (
                              <button
                                type="button"
                                onClick={onExtra}
                                className="today-attention-link inline-flex items-center gap-1.5"
                              >
                                <RotateCcw className="size-3.5" aria-hidden="true" />
                                Học thêm · {plan.stage1.totalDueCount} từ
                              </button>
                            )}
                          </div>
                        )
                      )}
                    </div>
                  </details>
                )}
              </div>
            )}
          </aside>
        ) : null}

        {/* LEFT RAIL — 3-step Daily Journey (Figma v4.1 `LỘ TRÌNH HÔM NAY`, visual col 1 on lg+) */}
        <nav className="today-journey-rail hidden lg:flex" aria-label="Lộ trình hôm nay">
          <p className="today-rail-kicker">Lộ trình hôm nay</p>
          <ol className="today-rail-list">
            <li>
              <button
                type="button"
                onClick={onOpenVocab ?? onExtra}
                className="today-rail-item"
              >
                <span
                  aria-hidden="true"
                  className={`today-rail-dot ${vocabDone ? 'is-done' : 'is-idle'}`}
                >
                  {vocabDone ? <Check className="size-3.5" strokeWidth={2.5} /> : null}
                </span>
                <span className="min-w-0 text-left">
                  <span className="today-rail-title">Ôn từ vựng</span>
                  <span className="today-rail-meta">
                    {loading ? 'Đang cập nhật…' : vocabDone ? 'Đã xong hôm nay' : `${dueVocabCount} từ đến hạn`}
                  </span>
                </span>
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={primary?.onOpen ?? onShowAssignments}
                className="today-rail-item is-active"
              >
                <span aria-hidden="true" className="today-rail-dot is-active" />
                <span className="min-w-0 text-left">
                  <span className="today-rail-title">
                    {heroReadingCover
                      ? friendlyHeroTitle
                      : primary
                        ? primary.title
                        : 'Hôm nay'}
                  </span>
                  <span className="today-rail-meta">
                    {heroReadingCover?.nextSectionTitle
                      ? `Đang đọc · ${heroReadingCover.nextSectionTitle}`
                      : resume
                        ? 'Đang làm dở'
                        : task?.status === 'needs_redo'
                          ? 'Cần sửa lại'
                          : 'Việc ưu tiên'}
                  </span>
                </span>
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={onSecondaryStep}
                className="today-rail-item"
              >
                <span
                  aria-hidden="true"
                  className={`today-rail-dot ${latestUnreadFeedback ? 'is-alert' : 'is-idle'}`}
                />
                <span className="min-w-0 text-left">
                  <span className="today-rail-title">{secondaryStepTitle}</span>
                  <span className="today-rail-meta">{secondaryStepMeta}</span>
                </span>
              </button>
            </li>
          </ol>
        </nav>
      </div>
    </section>
  );
}
