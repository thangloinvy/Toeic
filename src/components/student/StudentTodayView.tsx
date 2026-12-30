import type { TimelineRow } from './useStudentFeedbackTimeline';
import studyCardsArt from './art/cards.webp';
import readingNotebookArt from './art/reading.webp';
import { FluencyMascot } from '../reading/FluencyMascot';
import { StudyCoach } from './StudyCoach';
import React from 'react';
import { ArrowRight, Flag } from 'lucide-react';
import { type StudyBudget } from '../../utils/coaching';
import { formatExamReviewTime, type RecentExamReceipt } from './examResultReview';
import { hasReleasedExamScore } from '../../utils/studentProgressPeriods';
import { AssignmentTrack, ErrorBankRecord, JourneyActionType, PROGRESS_STATUS_META, ProgressCalculationResult, SpeedReadingAttemptRecord, StudentFeedbackNotificationRecord, StudentHubAssignmentItem, StudentHubPayload, StudentJourneyRailRecord, StudentTrackId, isReadingFeedbackModule } from '../../types';
import { STUDENT_ASSIGNMENT_TYPE_META } from '../../utils/studentCopyFormatter';
import { UnifiedStudentTask } from '../../utils/studentUnifiedTasks';
import { FcBentoMiniBar, FcElasticTabItem, FcElasticTabs } from '../ui/patterns';
import { StudentErrorBoundary } from './StudentErrorBoundary';
import { ReadingBookCover } from '../reading/ReadingBookCover';
import { StudentReadingShelfCard } from './StudentReadingShelfCard';
import { TodayTaskFeed } from './TodayTaskFeed';
import { Badge } from '../ui/badge';
import { startDailySession } from '../../utils/dailySessionPlanner';
import { DailyGuidedSessionHeroCard } from './DailyGuidedSessionHeroCard';
import { StudentDailyReflexCards } from './StudentDailyReflexCards';
import { StudentCockpitSidebar } from './StudentCockpitSidebar';
import { CompactJourneyBar } from './CompactJourneyBar';
import { COCKPIT_KIND_META, EXAM_TYPE_ICON_MAP, formatSmartDueBadge, formatVietnameseWeekdayDate, type AssignmentFilter, type StudentHubTabId } from './studentHubHelpers';
import type { DailyGuidedSessionPlan } from '../../utils/dailySessionPlanner';
import type { StudentReadingShelfModel } from '../../utils/studentReadingShelf';
import type { StorySceneLayers } from '../../types/reading';
import type { RankedWeaknessItem } from '../../utils/recommendationEngine';
import type { ComputedJourneyRailView, PinnedWeeklyGoalView } from '../../types/journeyRails';
import type { StudentProgressCohort } from '../../utils/studentProgressPeriods';
import type { UnifiedStudentTasksSummary } from '../../utils/studentUnifiedTasks';
import type { StudentClassSummary } from '../../types/classTrack';
import type { StudentTrackGoalItem } from '../../utils/studentGoalProfile';

interface StudentTodayViewProps {
  readingBooksState: "error" | "loading" | "ready" | "idle";
  handleRefreshHub: () => void;
  videoWorksheetError: string | null;
  hubData: StudentHubPayload;
  extrasState: "loading" | "ready" | "partial";
  dailySessionPlan: DailyGuidedSessionPlan;
  submittedCount: number;
  showTaskProgress: boolean;
  assignedCount: number;
  recent: RecentExamReceipt | null;
  reviewDue: string | null;
  onReviewRecentExam: (() => void) | undefined;
  firstUnreadFeedback: StudentFeedbackNotificationRecord | null;
  handleOpenFeedbackNotification: (notif: StudentFeedbackNotificationRecord) => void;
  recommendation: { task: UnifiedStudentTask; reason: string; due: number; resume: boolean; };
  fallbackPractice: { title: string; label: string; onOpen: () => void; } | null;
  readingShelf: StudentReadingShelfModel;
  cachedShelfBookPreview: { bookId: string; title: string; author: string | null; level: string | null; coverUrl: string | null; storySceneUrl: string | null; storySceneLayers: StorySceneLayers | null; completedSections: number; totalSections: number; nextSectionTitle: string | null; } | null;
  dueVocabCount: number;
  setActiveTab: React.Dispatch<React.SetStateAction<StudentHubTabId>>;
  handleOpenReadingBookshelf: () => void;
  todayTaskGroups: Record<AssignmentFilter, UnifiedStudentTask[]>;
  handleOpenUnifiedTask: (task: UnifiedStudentTask) => void;
  setBudget: React.Dispatch<React.SetStateAction<StudyBudget>>;
  practiceReady: boolean;
  loadingWeakness: boolean;
  loadingTasks: boolean;
  setDailySessionNonce: React.Dispatch<React.SetStateAction<number>>;
  setDailyGuidedMode: React.Dispatch<React.SetStateAction<"run" | "summary">>;
  setDailyGuidedOpen: React.Dispatch<React.SetStateAction<boolean>>;
  filterStudentId: string | undefined;
  assignFilter: AssignmentFilter;
  setAssignFilter: (filter: AssignmentFilter) => void;
  activeTracks: StudentTrackId[];
  trackFilterTabs: readonly FcElasticTabItem<"all" | AssignmentTrack>[];
  trackFilter: "all" | AssignmentTrack;
  setTrackFilter: React.Dispatch<React.SetStateAction<"all" | AssignmentTrack>>;
  hasIncompleteData: boolean;
  examById: Map<string, StudentHubAssignmentItem>;
  canResumeExam: (code: string) => boolean;
  feedbackNotifications: StudentFeedbackNotificationRecord[];
  dueParaphraseCount: number;
  setStartDueParaphrase: React.Dispatch<React.SetStateAction<boolean>>;
  bentoVocabChips: { id: string; word: string; meaning: string; }[];
  ownErrorItems: ErrorBankRecord[];
  topWeakness: RankedWeaknessItem;
  handleQuickPractice: () => void;
  writtenFeedbackItems: TimelineRow[];
  unreadWrittenCount: number;
  primaryJourneyView: { rails: ComputedJourneyRailView[]; pinnedGoal: PinnedWeeklyGoalView | null; latestTeacherUpdateAt: string | null; } | null;
  handleOpenPinnedJourneyAction: (action: { type: JourneyActionType; id?: string | null | undefined; }) => void;
  handleOpenReadingBook: (bookId: string) => void;
  progressCohort: StudentProgressCohort | null;
  today: string;
  speedWpmBars: FcBentoMiniBar[];
  collapsedAutoGradedItems: TimelineRow[];
  unifiedSummary: UnifiedStudentTasksSummary;
  setActiveSelfPractice: React.Dispatch<React.SetStateAction<{ title: string; subtitle?: string | undefined; items: ErrorBankRecord[]; batchEndIndex?: number | undefined; } | null>>;
  progressResult: ProgressCalculationResult | null;
  currentTotalScore: number;
  primaryGoalTargetLabel: string;
  enrolledClasses: StudentClassSummary[];
  studentTrackGoals: StudentTrackGoalItem[];
  journeyRails: StudentJourneyRailRecord[];
  speedAttempts: SpeedReadingAttemptRecord[];
  cumulativeAccuracyPct: number | null;
  writingCompletedCount: number;
  speakingCompletedCount: number;
  clinicCompletedCount: number;
  readingCompletedCount: number;
}

export function StudentTodayView({ readingBooksState, handleRefreshHub, videoWorksheetError, hubData, extrasState, dailySessionPlan,
  submittedCount, showTaskProgress, assignedCount, recent, reviewDue, onReviewRecentExam,
  firstUnreadFeedback, handleOpenFeedbackNotification, recommendation, fallbackPractice,
  readingShelf, cachedShelfBookPreview, dueVocabCount, setActiveTab, handleOpenReadingBookshelf,
  todayTaskGroups, handleOpenUnifiedTask, setBudget, practiceReady, loadingWeakness, loadingTasks,
  setDailySessionNonce, setDailyGuidedMode, setDailyGuidedOpen, filterStudentId, assignFilter,
  setAssignFilter, activeTracks, trackFilterTabs, trackFilter, setTrackFilter, hasIncompleteData,
  examById, canResumeExam, feedbackNotifications, dueParaphraseCount, setStartDueParaphrase,
  bentoVocabChips, ownErrorItems, topWeakness, handleQuickPractice, writtenFeedbackItems,
  unreadWrittenCount, primaryJourneyView, handleOpenPinnedJourneyAction, handleOpenReadingBook,
  progressCohort, today, speedWpmBars, collapsedAutoGradedItems, unifiedSummary,
  setActiveSelfPractice, progressResult, currentTotalScore, primaryGoalTargetLabel, enrolledClasses,
  studentTrackGoals, journeyRails, speedAttempts, cumulativeAccuracyPct, writingCompletedCount,
  speakingCompletedCount, clinicCompletedCount, readingCompletedCount }: StudentTodayViewProps) {
  return (
    <StudentErrorBoundary key="assignments" scope="Danh sách bài tập" compact>
      <div className="student-today">
        <div className="today-start">
            {readingBooksState === 'error' && (
              <button className="today-text-action" type="button" onClick={handleRefreshHub}>Chưa tải được sách · Thử lại</button>
            )}
            {videoWorksheetError === hubData.student.id && (
              <button className="today-text-action" type="button" onClick={handleRefreshHub}>
                Chưa tải được bài video · Thử lại
              </button>
            )}
            {extrasState === 'partial' && (
              <button className="today-text-action" type="button" onClick={handleRefreshHub}>
                Một số bài chưa tải được · Thử lại
              </button>
            )}

          {/* One next action: resume an exam, open an assignment, or practice. */}
          <DailyGuidedSessionHeroCard
            studentFirstName={hubData.student.name.trim().split(/\s+/).at(-1) ?? ''}
            dateLabel={formatVietnameseWeekdayDate(new Date())}
            onShowAssignments={() => {
              const feed = document.getElementById('student-today-feed-title');
              feed?.focus({ preventScroll: true });
              feed?.scrollIntoView({ block: 'start' });
            }}
            plan={dailySessionPlan}
            submittedCount={submittedCount}
            assignedCount={showTaskProgress ? assignedCount : 0}
            recentSubmission={recent ? {
              label: recent.label,
              status: recent.canSeeResult ? '' : 'Chờ giáo viên duyệt',
              reviewTime: reviewDue ? formatExamReviewTime(reviewDue) : '',
              onReview: recent.canSeeResult ? onReviewRecentExam : undefined,
            } : undefined}
            latestUnreadFeedback={
              firstUnreadFeedback
                ? {
                    title: firstUnreadFeedback.title || 'Thầy đã gửi góp ý mới',
                    preview: firstUnreadFeedback.summary_preview || '',
                    onOpen: () => void handleOpenFeedbackNotification(firstUnreadFeedback),
                  }
                : null
            }
            recommendation={recommendation}
            fallbackPractice={fallbackPractice}
            activeShelfBook={(() => {
              const topBook = readingShelf.activeBooks[0] ?? readingShelf.allBooks[0];
              if (topBook) {
                return {
                  bookId: topBook.bookId,
                  title: topBook.title,
                  author: topBook.author,
                  level: topBook.level,
                  coverUrl: topBook.coverUrl,
                  storySceneUrl: topBook.storySceneUrl,
                  storySceneLayers: topBook.storySceneLayers,
                  completedSections: topBook.completedSections,
                  totalSections: topBook.totalSections,
                  nextSectionTitle: topBook.nextSectionTitle,
                };
              }
              // Immediately show the authenticated student's cached StoryScene preview while books load.
              return readingBooksState === 'idle' || readingBooksState === 'loading'
                ? cachedShelfBookPreview
                : null;
            })()}
            dueVocabCount={dueVocabCount}
            onOpenVocab={() => setActiveTab('srs')}
            onOpenReading={handleOpenReadingBookshelf}
            secondaryTask={(() => {
              const nextTask = todayTaskGroups.todo.find(
                (t) => t.id !== recommendation.task?.id
              );
              if (!nextTask) return null;
              return {
                title: nextTask.title,
                subtitle: nextTask.subtitle,
                onOpen: () => handleOpenUnifiedTask(nextTask),
              };
            })()}
            onBudget={setBudget}
            onOpen={handleOpenUnifiedTask}
            onExtra={() => setActiveTab('srs')}
            ready={practiceReady}
            onRefresh={handleRefreshHub}
            loading={loadingWeakness || loadingTasks}
            onStartSession={() => {
              startDailySession(dailySessionPlan);
              setDailySessionNonce(n => n+1);
              setDailyGuidedMode('run');
              setDailyGuidedOpen(true);
            }}
            onViewTodaySummary={() => {
              setDailyGuidedMode('summary');
              setDailyGuidedOpen(true);
            }}
          />
        </div>

        <div className="today-workbench">
          <section className="today-feed" aria-labelledby="student-today-feed-title">
            <TodayTaskFeed
              key={filterStudentId}
              progress={showTaskProgress && (
                <div className="mb-3 flex flex-wrap items-center gap-3 text-xs font-semibold tabular-nums">
                  <span>Đã nộp hoặc hoàn thành {submittedCount}/{assignedCount} bài</span>
                  <div role="progressbar" aria-label="Bài tập đã nộp hoặc hoàn thành" aria-valuemin={0}
                    aria-valuenow={submittedCount} aria-valuemax={assignedCount}
                    className="h-1.5 min-w-20 flex-1 overflow-hidden rounded-full bg-[var(--fc-ui-divider)]">
                    <div className="fc-session-fill h-full origin-left rounded-full bg-[var(--fc-ui-primary)]"
                      style={{ transform: `scaleX(${submittedCount / assignedCount})` }} />
                  </div>
                </div>
              )}
              value={assignFilter}
              groups={todayTaskGroups}
              onChange={setAssignFilter}
              trackFilters={reset => activeTracks.length > 1 && (
                <div className="today-track-filters">
                  <FcElasticTabs
                    size="sm"
                    items={trackFilterTabs}
                    value={trackFilter}
                    onChange={(next) => {
                      setTrackFilter(next);
                      reset();
                    }}
                  />
                </div>
              )}
            >
              {(filter, preview, visibleTasks, searching) => {
                return visibleTasks.length === 0 ? (
                  <p className="today-feed-empty flex items-center gap-3" role="status">
                    {extrasState === 'ready' && <FluencyMascot variant="relaxed" />}
                    {loadingTasks ? 'Đang cập nhật danh sách bài tập…'
                      : extrasState === 'partial' || hasIncompleteData ? 'Danh sách bài tập chưa tải đầy đủ.'
                        : searching ? 'Không tìm thấy bài trong mục này. Em thử tên khác hoặc mã đề nhé.'
                        : filter === 'completed' ? 'Chưa có bài đã nộp hoặc hoàn thành.'
                          : filter === 'redo' ? 'Không có bài cần sửa trong danh sách này.'
                            : 'Không có bài cần làm trong danh sách này.'}
                  </p>
                ) : (
                  <ul className="today-ledger">
                    {visibleTasks.map((task, idx) => {
                        const exam = task.kind === 'exam' && task.targetId ? examById.get(task.targetId) : undefined;
                        const examType = exam ? STUDENT_ASSIGNMENT_TYPE_META[exam.type] : null;
                        const kind = COCKPIT_KIND_META[task.kind];
                        const KindIcon = examType ? EXAM_TYPE_ICON_MAP[examType.iconName] : kind.icon;
                        const due = task.dueAt ? formatSmartDueBadge(task.dueAt, task.isOverdue) : null;
                        const hasDraft = task.examCode && canResumeExam(task.examCode) &&
                          (task.status === 'not_started' || task.status === 'needs_redo');
                        const reading = task.readingProgress;
                        const unread = reading && feedbackNotifications.some(n => isReadingFeedbackModule(n.module_type) &&
                          !n.seen_at && n.container_id === reading.bookId);
                        const status = hasDraft ? 'Đang làm dở'
                          : task.status !== 'not_started' ? PROGRESS_STATUS_META[task.status].shortLabel : null;
                        const action = hasDraft ? 'Tiếp tục làm bài' : task.actionLabel;
                        const spokenAction = action === 'Làm bài ngay' ? 'Làm bài' : action;
                        const minutes = task.estimatedMinutes ?? task.timeLimitMinutes;
                        const hasSubtitleDuration = /\b\d+\s*phút\b/.test(task.subtitle);
                        const readingPct = reading
                          ? reading.total > 0
                            ? Math.min(100, Math.round((reading.completed / reading.total) * 100))
                            : 0
                          : 0;
                        return (
                          <li
                            key={task.id}
                            data-testid={preview ? undefined : `student-task-card-${idx}`}
                            className={`group today-ledger-row${reading ? ' today-ledger-row--reading' : ''}`}
                          >
                            {reading ? (
                              <ReadingBookCover
                                title={task.title}
                                coverUrl={reading.coverUrl}
                                level={reading.level}
                                size="card"
                                completedBadge={task.status === 'completed'}
                                onClick={() => handleOpenUnifiedTask(task)}
                              />
                            ) : task.track === 'toeic' && /part[ -]*[67]\b/i.test(`${task.title} ${task.subtitle} ${task.rawCode ?? ''}`) ? (
                              <img src={readingNotebookArt} width={250} height={272} loading="lazy"
                                className="today-task-art" alt="" />
                            ) : (
                              <span className="today-kind-icon" aria-hidden="true">
                                <KindIcon className="size-4" />
                              </span>
                            )}
                            <div className="today-task-body">
                              <div className="today-task-meta">
                                <span>{examType?.fullLabel ?? kind.label}</span>
                                {reading?.level && <span>{reading.level}</span>}
                                {status && (
                                  <Badge
                                    variant="secondary"
                                    data-tone={task.status === 'needs_redo' ? 'attention' : undefined}
                                    className={
                                      task.status === 'needs_redo'
                                        ? 'h-5 px-2 text-xs font-bold bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-fc-error/30'
                                        : task.status === 'completed'
                                          ? 'h-5 px-2 text-xs font-bold bg-fc-success-bg text-fc-success-ink border border-fc-success/30'
                                          : 'h-5 px-2 text-xs font-bold bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-fc-selected-border/70'
                                    }
                                  >
                                    {status}
                                  </Badge>
                                )}
                                {unread && (
                                  <Badge
                                    variant="destructive"
                                    data-tone="attention"
                                    className="h-5 px-2 text-xs font-bold bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-fc-error/30"
                                  >
                                    Nhận xét mới
                                  </Badge>
                                )}
                                {due && <span data-tone={due.urgent ? 'attention' : undefined}>{due.label}</span>}
                              </div>
                              <h3
                                id={`today-task-title-${task.id}`}
                                style={reading ? { fontFamily: 'var(--fc-font-display)' } : undefined}
                              >
                                {task.title}
                              </h3>
                              <p>{task.subtitle}{!hasSubtitleDuration &&
                                (minutes && minutes > 0 ? ` · Khoảng ${minutes} phút` : ' · Chưa có thời lượng')}</p>
                              {reading ? (
                                <div className="space-y-1 pt-0.5">
                                  <p className="today-task-result">
                                    Đã xong {reading.completed}/{reading.total} mục
                                    {(reading.avgWpm ?? 0) > 0 ? ` · ${reading.avgWpm} WPM` : ''}
                                  </p>
                                  <div className="h-1.5 w-full max-w-[220px] rounded-full bg-[var(--fc-ui-workspace)] overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-[var(--fc-study-primary)] transition-all duration-300"
                                      style={{ width: `${readingPct}%` }}
                                    />
                                  </div>
                                </div>
                              ) : task.scoreLabel && (task.kind !== 'exam' || hasReleasedExamScore(exam)) && (
                                <p className="today-task-result">{task.scoreLabel}</p>
                              )}
                              {task.teacherNote && <p className="today-task-note">Thầy/cô: {task.teacherNote}</p>}
                            </div>
                            <button type="button" className="today-row-action" onClick={() => handleOpenUnifiedTask(task)}
                              aria-label={`${spokenAction} ${task.title}`}>
                              <span>{action}</span><ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                            </button>
                          </li>
                        );
                    })}
                  </ul>
                );
              }}
            </TodayTaskFeed>

            <details className="today-secondary-practice">
              <summary>Luyện thêm từ vựng và câu hay sai</summary>
              {dueVocabCount === 0 ? (
                <div className="today-vocab-reminder mb-2">
                  <img src={studyCardsArt} width={360} height={257} alt="" loading="lazy" />
                  <div>
                    <p>Từ vựng của em</p>
                    <button className="today-text-action" type="button" onClick={() => setActiveTab('srs')}>
                      Ôn từ vựng <ArrowRight className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ) : null}
              <StudentDailyReflexCards
                dueVocabCount={dueVocabCount}
                dueParaphraseCount={dueParaphraseCount}
                onOpenParaphraseDue={() => { setStartDueParaphrase(true); setActiveTab('paraphrase'); }}
                totalVocabCount={hubData.vocab_cards.length}
                vocabPreviewChips={bentoVocabChips}
                activeErrorCount={ownErrorItems.length}
                topWeaknessTitle={topWeakness?.prescription.weaknessTitle ?? null}
                onOpenSrs={() => setActiveTab('srs')}
                onOpenArcade={() => setActiveTab('arcade')}
                onStartQuickFive={handleQuickPractice}
                onOpenInsights={() => setActiveTab('insights')}
              />
            </details>
          </section>

          <aside className="today-study-shelf" aria-label="Nhận xét mới và đọc mở rộng">
            {writtenFeedbackItems.length > 0 ? (
              <section className="today-feedback-strip" aria-labelledby="today-feedback-heading">
                <div className="today-feedback-head">
                  <h2 id="today-feedback-heading">Nhận xét từ thầy/cô</h2>
                  {unreadWrittenCount > 0 ? (
                    <Badge
                      variant="destructive"
                      className="today-feedback-badge h-5 px-2 text-xs font-bold tabular-nums"
                    >
                      {unreadWrittenCount} mới
                    </Badge>
                  ) : null}
                </div>
                <ul className="today-feedback-list">
                  {writtenFeedbackItems.slice(0, 2).map((item) => (
                    <li key={item.id} className="today-feedback-item">
                      <div className="min-w-0">
                        <p className="today-feedback-title">{item.title}</p>
                        <p className="today-feedback-meta">
                          {item.subtitle} · {item.timestamp}
                        </p>
                        {item.note ? (
                          <p className="today-feedback-quote">“{item.note}”</p>
                        ) : null}
                      </div>
                      {item.actionLabel && item.onAction ? (
                        <button
                          type="button"
                          className="today-text-action"
                          onClick={item.onAction}
                        >
                          <span>{item.actionLabel}</span>
                          <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {writtenFeedbackItems.length > 2 ? (
                  <button
                    type="button"
                    className="today-text-action"
                    onClick={() => {
                      const details = document.getElementById('student-today-performance') as HTMLDetailsElement | null;
                      if (details) {
                        details.open = true;
                        details.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }
                    }}
                  >
                    Xem tất cả {writtenFeedbackItems.length} nhận xét <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                  </button>
                ) : null}
              </section>
            ) : null}
            {primaryJourneyView?.pinnedGoal ? (
              <section className="today-weekly-goal-strip" aria-labelledby="today-weekly-goal-heading">
                <div className="today-weekly-goal-kicker" id="today-weekly-goal-heading">
                  <Flag className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>Mốc nhỏ tuần này · {primaryJourneyView.pinnedGoal.railLabel}</span>
                </div>
                <p className="today-weekly-goal-text">
                  “{primaryJourneyView.pinnedGoal.goalText}”
                </p>
                <div className="today-weekly-goal-actions">
                  {primaryJourneyView.pinnedGoal.actionType ? (
                    <button
                      type="button"
                      className="today-text-action"
                      onClick={() =>
                        handleOpenPinnedJourneyAction({
                          type: primaryJourneyView.pinnedGoal!.actionType!,
                          id: primaryJourneyView.pinnedGoal!.actionId,
                        })
                      }
                    >
                      <span>{primaryJourneyView.pinnedGoal.actionLabel || 'Luyện mốc này ngay'}</span>
                      <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                    </button>
                  ) : <span />}
                  <button
                    type="button"
                    className="today-sub-link text-xs font-semibold underline underline-offset-4"
                    onClick={() => {
                      const details = document.getElementById('student-today-performance') as HTMLDetailsElement | null;
                      if (details) {
                        details.open = true;
                        details.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }
                    }}
                  >
                    Xem bản đồ
                  </button>
                </div>
              </section>
            ) : null}
            {dueVocabCount > 0 ? (
              <div className="today-vocab-compact">
                <span className="today-vocab-count text-sm font-semibold tabular-nums">
                  {dueVocabCount} từ vựng đến hạn hôm nay
                </span>
                <button className="today-text-action" type="button" onClick={() => setActiveTab('srs')}>
                  Ôn ngay <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            ) : null}
            <StudentReadingShelfCard
              shelf={readingShelf}
              onOpenBook={handleOpenReadingBook}
              onOpenBookshelf={handleOpenReadingBookshelf}
            />
          </aside>

          <details id="student-today-performance" className="today-secondary-practice today-performance">
            <summary>Tiến độ, lộ trình và nhận xét cũ</summary>
            <div className="space-y-4 pt-2">
              {/* Teacher notes and recent performance, not part of the task queue. */}
              <StudentCockpitSidebar
                studentId={hubData.student.id}
                progressCohort={progressCohort}
                today={today}
                activeTracks={activeTracks}
                speedBars={speedWpmBars}
                feedbackItems={writtenFeedbackItems}
                collapsedAutoGradedItems={collapsedAutoGradedItems}
                unreadFeedbackCount={unreadWrittenCount}
                completedToday={dailySessionPlan.completedTodayTotal}
                totalToday={
                  dailySessionPlan.completedTodayTotal +
                  dailySessionPlan.remainingTodayTotal
                }
                completedTasksCount={unifiedSummary.completedCount}
                totalTasksCount={unifiedSummary.totalCount}
                onStartDailyPractice={() => {
                  startDailySession(dailySessionPlan);
                  setDailySessionNonce((n) => n + 1);
                  setDailyGuidedMode('run');
                  setDailyGuidedOpen(true);
                }}
                onOpenUnifiedProgress={() => {
                  setActiveSelfPractice(null);
                  setActiveTab('insights');
                }}
              />

              <StudyCoach studentId={hubData.student.id} dateKey={today} errors={ownErrorItems}
                mastery={progressResult?.summary.error_bank_summary?.tag_mastery_list ?? []}
                focus={topWeakness?.tagLabel} current={currentTotalScore}
                target={hubData.student.active_tracks?.includes('toeic') ? hubData.student.target_score : undefined} />

              {/* Thanh Lộ trình Thu gọn Thông minh (CompactJourneyBar) */}
              <CompactJourneyBar
                progressResult={progressResult}
                goalTargetLabel={primaryGoalTargetLabel}
                student={hubData.student}
                enrolledClasses={enrolledClasses}
                trackGoals={studentTrackGoals}
                journeyRails={journeyRails}
                errorBank={ownErrorItems}
                speedReadingAttempts={speedAttempts}
                completedTasksCount={unifiedSummary.completedCount}
                totalTasksCount={unifiedSummary.totalCount}
                cumulativeAccuracyPct={cumulativeAccuracyPct}
                writingCompletedCount={writingCompletedCount}
                speakingCompletedCount={speakingCompletedCount}
                clinicCompletedCount={clinicCompletedCount}
                readingCompletedCount={readingCompletedCount}
                onOpenPinnedAction={handleOpenPinnedJourneyAction}
                onNavigateAction={(target) => {
                  if (target === 'reading') {
                    if (readingShelf.allBooks.length === 1) {
                      handleOpenReadingBook(readingShelf.allBooks[0].bookId);
                    } else {
                      handleOpenReadingBookshelf();
                    }
                    return;
                  }
                  if (
                    target === 'srs' ||
                    target === 'arcade' ||
                    target === 'insights'
                  ) {
                    setActiveTab(target);
                  }
                }}
              />
            </div>
          </details>
        </div>
      </div>
    </StudentErrorBoundary>
  );
}
