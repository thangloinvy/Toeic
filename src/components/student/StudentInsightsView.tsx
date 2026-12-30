import React, { Suspense } from 'react';
import { ArrowRight, PlayCircle } from 'lucide-react';
import { formatExamReviewTime } from './examResultReview';
import { getSpacingLockState } from '../../utils/transferMasteryEngine';
import { hasReleasedExamScore } from '../../utils/studentProgressPeriods';
import { type ProgressTimePreset, type UnifiedProgressActionKind } from '../../utils/unifiedStudentProgress';
import { ErrorBankRecord, JourneyActionType, ProgressCalculationResult, SpeedReadingAttemptRecord, StudentHubAssignmentItem, StudentHubPayload, StudentJourneyRailRecord, StudentTrackId, StudentWeaknessProfilePayload, TRACK_META } from '../../types';
import { toStudentActionableTip } from '../../utils/studentCopyFormatter';
import { UnifiedStudentTask } from '../../utils/studentUnifiedTasks';
import { getErrorMasteryThreshold } from '../../utils/errorMasteryConfig';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { WorkspacePanelSkeleton } from '../ui/Skeleton';
import { StudentErrorBoundary } from './StudentErrorBoundary';
import { type StudentHubTabId } from './studentHubHelpers';
import type { RankedWeaknessItem, PartHealthScore } from '../../utils/recommendationEngine';
import type { UnifiedStudentProgressResult, ProgressTimeRange } from '../../utils/unifiedStudentProgress';
import type { StudentTrackGoalItem } from '../../utils/studentGoalProfile';
import type { StudentClassSummary } from '../../types/classTrack';
import type { UnifiedStudentTasksSummary } from '../../utils/studentUnifiedTasks';
import type { StudentReadingShelfModel } from '../../utils/studentReadingShelf';

const SelfPracticeDrill = lazyWithRetry(
  () => import('../SelfPracticeDrill').then((m) => ({ default: m.SelfPracticeDrill })),
  'SelfPracticeDrill',
);
const MultiTrackRoadmapSection = lazyWithRetry(
  () =>
    import('../MultiTrackRoadmapSection').then((m) => ({
      default: m.MultiTrackRoadmapSection,
    })),
  'MultiTrackRoadmapSection',
);
const StudentUnifiedProgressPanel = lazyWithRetry(
  () =>
    import('./StudentUnifiedProgressPanel').then((m) => ({
      default: m.StudentUnifiedProgressPanel,
    })),
  'StudentUnifiedProgressPanel',
);

interface StudentInsightsViewProps {
  activeSelfPractice: { title: string; subtitle?: string | undefined; items: ErrorBankRecord[]; batchEndIndex?: number | undefined; } | null;
  activePin: string;
  hubData: StudentHubPayload;
  ownErrorItems: ErrorBankRecord[];
  setActiveSelfPractice: React.Dispatch<React.SetStateAction<{ title: string; subtitle?: string | undefined; items: ErrorBankRecord[]; batchEndIndex?: number | undefined; } | null>>;
  topWeakness: RankedWeaknessItem;
  loadWeaknessProfile: (pinToUse: string, stuId?: string | null | undefined) => Promise<void>;
  setWeaknessProfile: React.Dispatch<React.SetStateAction<StudentWeaknessProfilePayload | null>>;
  setHubData: React.Dispatch<React.SetStateAction<StudentHubPayload | null>>;
  onNotify: ((msg: string, type?: "success" | "info" | "error" | undefined) => void) | undefined;
  unifiedProgress: UnifiedStudentProgressResult | null;
  loadingWeakness: boolean;
  weaknessProfile: StudentWeaknessProfilePayload | null;
  dueVocabCount: number;
  studentTrackGoals: StudentTrackGoalItem[];
  progressTimeRange: ProgressTimeRange;
  setProgressTimePreset: React.Dispatch<React.SetStateAction<ProgressTimePreset>>;
  setProgressCustomStart: React.Dispatch<React.SetStateAction<string>>;
  setProgressCustomEnd: React.Dispatch<React.SetStateAction<string>>;
  handleUnifiedProgressAction: (kind: UnifiedProgressActionKind) => void;
  submittedCount: number;
  assignedCount: number;
  cumulativeAccuracyPct: number | null;
  filteredOwnErrorItems: ErrorBankRecord[];
  recommendation: { task: UnifiedStudentTask; reason: string; due: number; resume: boolean; };
  fallbackPractice: { title: string; label: string; onOpen: () => void; } | null;
  handleOpenUnifiedTask: (task: UnifiedStudentTask) => void;
  setActiveTab: React.Dispatch<React.SetStateAction<StudentHubTabId>>;
  setInsightsTrackFilter: React.Dispatch<React.SetStateAction<"all" | StudentTrackId>>;
  insightsTrackFilter: "all" | StudentTrackId;
  insightsClock: number;
  examById: Map<string, StudentHubAssignmentItem>;
  rankedWeaknesses: RankedWeaknessItem[];
  publishedAssignments: StudentHubAssignmentItem[];
  partHealthScores: PartHealthScore[];
  enrolledClasses: StudentClassSummary[];
  progressResult: ProgressCalculationResult | null;
  journeyRails: StudentJourneyRailRecord[];
  speedAttempts: SpeedReadingAttemptRecord[];
  unifiedSummary: UnifiedStudentTasksSummary;
  writingCompletedCount: number;
  speakingCompletedCount: number;
  clinicCompletedCount: number;
  readingCompletedCount: number;
  handleOpenPinnedJourneyAction: (action: { type: JourneyActionType; id?: string | null | undefined; }) => void;
  readingShelf: StudentReadingShelfModel;
  handleOpenReadingBook: (bookId: string) => void;
  handleOpenReadingBookshelf: () => void;
}

export function StudentInsightsView({ activeSelfPractice, activePin, hubData, ownErrorItems, setActiveSelfPractice, topWeakness,
  loadWeaknessProfile, setWeaknessProfile, setHubData, onNotify, unifiedProgress, loadingWeakness,
  weaknessProfile, dueVocabCount, studentTrackGoals, progressTimeRange, setProgressTimePreset,
  setProgressCustomStart, setProgressCustomEnd, handleUnifiedProgressAction, submittedCount,
  assignedCount, cumulativeAccuracyPct, filteredOwnErrorItems, recommendation, fallbackPractice,
  handleOpenUnifiedTask, setActiveTab, setInsightsTrackFilter, insightsTrackFilter, insightsClock,
  examById, rankedWeaknesses, publishedAssignments, partHealthScores, enrolledClasses,
  progressResult, journeyRails, speedAttempts, unifiedSummary, writingCompletedCount,
  speakingCompletedCount, clinicCompletedCount, readingCompletedCount, handleOpenPinnedJourneyAction,
  readingShelf, handleOpenReadingBook, handleOpenReadingBookshelf }: StudentInsightsViewProps) {
  return (
    <StudentErrorBoundary key="insights" scope="Phân tích điểm yếu" compact>
      {activeSelfPractice ? (
      <Suspense fallback={<WorkspacePanelSkeleton title="Đang mở Gói rèn phản xạ nhanh..." />}>
        <SelfPracticeDrill
          title={activeSelfPractice.title}
          subtitle={activeSelfPractice.subtitle}
          items={activeSelfPractice.items}
          pin={activePin}
          studentId={hubData.student.id}
          studentName={hubData.student.name}
          remainingErrorCount={
            activeSelfPractice.batchEndIndex !== undefined
              ? Math.max(0, ownErrorItems.length - activeSelfPractice.batchEndIndex)
              : 0
          }
          onPracticeNextBatch={
            activeSelfPractice.batchEndIndex !== undefined
              ? () => {
                  const start = activeSelfPractice.batchEndIndex ?? 0;
                  const nextSlice = ownErrorItems.slice(start, start + 5);
                  if (nextSlice.length === 0) return;
                  setActiveSelfPractice({
                    title: `Gói rèn phản xạ nhanh · ${nextSlice.length} câu tiếp theo`,
                    subtitle: topWeakness?.prescription.weaknessTitle
                      ? toStudentActionableTip(topWeakness.prescription.weaknessTitle)
                      : 'Rèn tập trung 5 câu hay sai để xóa lỗi tận gốc',
                    items: nextSlice,
                    batchEndIndex: start + nextSlice.length,
                  });
                }
              : undefined
          }
          onBackToRecommendations={() => {
            setActiveSelfPractice(null);
            void loadWeaknessProfile(activePin, hubData.student.id);
          }}
          onAttemptRecorded={(errorBankId, isCorrect, updated) => {
            setWeaknessProfile((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                error_items: prev.error_items
                  .map((it) => {
                  if (it.id !== errorBankId) return it;
                  const threshold = it.mastery_threshold ?? getErrorMasteryThreshold();
                  const nextConsec =
                    updated?.consecutive_correct_count ??
                    (isCorrect ? (it.consecutive_correct_count ?? 0) + 1 : 0);
                  const nextStatus =
                    updated?.status ??
                    (nextConsec >= threshold
                      ? 'mastered'
                      : isCorrect && it.status === 'new'
                        ? 'reviewing'
                        : it.status);
                  return {
                    ...it,
                    consecutive_correct_count: nextConsec,
                    status: nextStatus,
                  };
                })
                .filter((it) => it.status !== 'mastered'),
            };
          });
        }}
        onVocabProposed={(savedCard) =>
          setHubData((prev) => {
            if (!prev) return prev;
            if ((savedCard.status ?? 'approved') === 'approved') {
              const list = prev.vocab_cards ?? [];
              const exists = list.some((c) => c.id === savedCard.id);
              return {
                ...prev,
                vocab_cards: exists
                  ? list.map((c) => (c.id === savedCard.id ? savedCard : c))
                  : [savedCard, ...list],
              };
            }
            const list = prev.pending_vocab_cards ?? [];
            const exists = list.some((c) => c.id === savedCard.id);
            return {
              ...prev,
              pending_vocab_cards: exists
                ? list.map((c) => (c.id === savedCard.id ? savedCard : c))
                : [savedCard, ...list],
            };
          })
        }
        onNotify={onNotify}
      />
      </Suspense>
    ) : !unifiedProgress || (loadingWeakness && !weaknessProfile) ? (
      <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center text-sm text-[var(--fc-ui-muted)]">
        Đang phân tích dữ liệu điểm yếu &amp; đề xuất lộ trình riêng cho em...
      </div>
    ) : (
      <div className="space-y-5">
        <Suspense fallback={<WorkspacePanelSkeleton title="Đang tải Phân tích tiến bộ..." />}>
          <StudentUnifiedProgressPanel
            result={unifiedProgress}
            vocabCards={hubData.vocab_cards}
            dueVocabCount={dueVocabCount}
            currentLevel={studentTrackGoals.find((goal) => goal.track === 'communication')?.currentLabel}
            range={progressTimeRange}
            onPresetChange={(preset) => setProgressTimePreset(preset)}
            onCustomChange={(start, end) => {
              setProgressCustomStart(start);
              setProgressCustomEnd(end);
              setProgressTimePreset('custom');
            }}
            onAction={handleUnifiedProgressAction}
          />
        </Suspense>
        {/* BP09: 3-question synthesis strip (flat surface divided by 1px rules) */}
        <section
          data-testid="student-insights-three-questions"
          aria-label="Tổng hợp tiến bộ theo 3 câu hỏi"
          className="rounded-2xl border border-[var(--fc-ui-divider)] bg-white overflow-hidden grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--fc-ui-divider)]"
        >
          <div className="p-4 sm:p-5 space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--fc-study-success-ink)]">
              1. Em đã tiến bộ ở đâu?
            </p>
            <p
              className="text-xl font-semibold text-[var(--fc-ui-text)] tabular-nums"
              style={{ fontFamily: 'var(--fc-font-display)' }}
            >
              {submittedCount}/{assignedCount} bài đã nộp
            </p>
            <p className="text-xs sm:text-sm text-[var(--fc-ui-muted)] leading-relaxed">
              {cumulativeAccuracyPct !== null
                ? `Độ chính xác tích lũy ${cumulativeAccuracyPct}% qua các bài đã công bố.`
                : 'Hoàn thành thêm bài tập để xem xu hướng chính xác.'}
            </p>
          </div>
          <div className="p-4 sm:p-5 space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--fc-study-error)]">
              2. Em đang gặp khó khăn gì?
            </p>
            <p
              className="text-base sm:text-lg font-semibold text-[var(--fc-ui-text)] leading-snug line-clamp-2"
              style={{ fontFamily: 'var(--fc-font-display)' }}
            >
              {topWeakness?.prescription.weaknessTitle || 'Chưa ghi nhận lỗ hổng lớn'}
            </p>
            <p className="text-xs sm:text-sm text-[var(--fc-ui-muted)] tabular-nums">
              {filteredOwnErrorItems.length > 0
                ? `${filteredOwnErrorItems.length} câu đang cần ôn lại trong Kho lỗi.`
                : 'Các câu đã nộp hiện đều đang ở trạng thái tốt.'}
            </p>
          </div>
          <div className="p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--fc-study-primary)]">
                3. Hôm nay nên luyện gì tiếp?
              </p>
              <p
                className="text-base sm:text-lg font-semibold text-[var(--fc-ui-text)] leading-snug line-clamp-2"
                style={{ fontFamily: 'var(--fc-font-display)' }}
              >
                {recommendation.task?.title || fallbackPractice?.title || 'Ôn nhẹ từ vựng đến hạn'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (recommendation.task) handleOpenUnifiedTask(recommendation.task);
                else if (fallbackPractice) fallbackPractice.onOpen();
                else setActiveTab('srs');
              }}
              className="fc-press-btn self-start inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white"
            >
              <span>
                {recommendation.task
                  ? 'Mở bài ngay'
                  : fallbackPractice
                    ? fallbackPractice.label
                    : 'Ôn từ vựng'}
              </span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        </section>
        {(hubData.student.active_tracks ?? ['toeic']).length > 1 ? (
          <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-3 flex flex-wrap items-center gap-2 shadow-xs">
            <span className="text-xs font-bold text-[var(--fc-ui-muted)] px-1">
              Lọc phân tích theo hệ học:
            </span>
            <button
              type="button"
              onClick={() => setInsightsTrackFilter('all')}
              aria-pressed={insightsTrackFilter === 'all'}
              className={`min-h-11 px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                insightsTrackFilter === 'all'
                  ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                  : 'bg-[var(--fc-ui-paper)] text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-ui-workspace)]'
              }`}
            >
              Tất cả hệ học
            </button>
            {(hubData.student.active_tracks ?? ['toeic']).map((tr) => (
              <button
                key={tr}
                type="button"
                onClick={() => setInsightsTrackFilter(tr)}
                aria-pressed={insightsTrackFilter === tr}
                className={`min-h-11 px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                  insightsTrackFilter === tr
                    ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                    : 'bg-[var(--fc-ui-paper)] text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-ui-workspace)]'
                }`}
              >
                {TRACK_META[tr]?.label ?? tr.toUpperCase()}
              </button>
            ))}
          </div>
        ) : null}

        <section aria-labelledby="insights-priority-heading" className="min-w-0 rounded-2xl border border-[var(--fc-ui-divider)] bg-white p-4 sm:p-6">
          <h2 id="insights-priority-heading" className="text-xs font-bold uppercase tracking-wide text-[var(--fc-ui-muted)]">
            Ưu tiên cải thiện
          </h2>
          {(() => {
            const nowMs = insightsClock;
            const releaseAllowed = (item: ErrorBankRecord) => {
              const assignment = examById.get(item.assignment_id ?? '');
              return assignment?.show_result_immediately !== false;
            };
            const groups = rankedWeaknesses.map(weakness => {
              const ids = new Set(weakness.errorBankIds);
              return { weakness, items: filteredOwnErrorItems.filter(item => ids.has(item.id)) };
            }).filter(group => group.items.length > 0);
            const readyIndex = groups.findIndex(group =>
              group.items.some(item => releaseAllowed(item) && !getSpacingLockState(item, nowMs).locked));
            const primaryIndex = Math.max(0, readyIndex);
            const ordered = groups.length
              ? [groups[primaryIndex], ...groups.filter((_, index) => index !== primaryIndex)] : [];
            const latestScored = publishedAssignments
              .filter(a => (insightsTrackFilter === 'all' || a.track === insightsTrackFilter) && hasReleasedExamScore(a))
              .sort((a, b) => Date.parse(b.latest_submission?.submitted_at ?? '') - Date.parse(a.latest_submission?.submitted_at ?? ''))[0];
            const score = latestScored?.latest_submission;
            const accuracy = score && score.score_total > 0 ? Math.round(score.score_correct / score.score_total * 100) : null;
            const renderGroup = ({ weakness: w, items }: (typeof ordered)[number], primary: boolean) => {
              const title = `Part ${w.part} · ${w.tag === 'p56_conj_prep' ? 'Liên từ và giới từ' :
                w.prescription.weaknessTitle.replace(/^Part\s+[\d–-]+\s*·\s*/i, '').replace(/Liên từ vs\.? Giới từ/i, 'Liên từ và giới từ')}`;
              const waitingForRelease = items.some(item => !releaseAllowed(item));
              const timing = items.filter(releaseAllowed).map(item => ({ item, lock: getSpacingLockState(item, nowMs) }));
              const readyCount = timing.filter(({ lock }) => !lock.locked).length;
              const next = timing.filter(({ lock }) => lock.locked && lock.unlockAtIso)
                .sort((a, b) => a.lock.remainingMs - b.lock.remainingMs)[0]?.lock.unlockAtIso;
              const nextLabel = next ? formatExamReviewTime(next, new Date(nowMs)) : '';
              const releasedExplanations = timing
                .filter(({ item, lock }) => lock.locked && item.assignment_id && item.explanation?.trim() &&
                  hasReleasedExamScore(examById.get(item.assignment_id ?? '')))
                .map(({ item }) => item);
              const body = (
                <div className="space-y-2 pb-3">
                  <p className="text-sm text-[var(--fc-ui-muted)]">{w.prescription.studentQuickTip}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {readyCount > 0 && (
                      <button type="button" aria-label={`Luyện ${readyCount} câu: ${title}`}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--fc-study-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--fc-study-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                        onClick={() => {
                          const ready = items.filter(item => releaseAllowed(item) && !getSpacingLockState(item).locked);
                          if (ready.length) setActiveSelfPractice({
                            title, subtitle: w.prescription.studentQuickTip, items: ready,
                          });
                        }}>
                        <PlayCircle className="size-4" aria-hidden="true" /> Luyện {readyCount} câu
                      </button>
                    )}
                    {nextLabel && <p className="text-sm text-[var(--fc-ui-muted)]">
                      {readyCount > 0 ? 'Các câu còn lại mở ôn từ' : 'Mở ôn lúc'} {nextLabel}
                    </p>}
                  </div>
                  {waitingForRelease && <p className="text-sm text-[var(--fc-ui-muted)]">Có câu đang chờ giáo viên công bố kết quả.</p>}
                  {releasedExplanations.length > 0 && (
                    <details className="text-sm">
                      <summary className="flex min-h-11 w-fit cursor-pointer items-center font-semibold text-[var(--fc-study-primary)] underline underline-offset-4">
                        Xem lại lời giải ({releasedExplanations.length} câu)
                      </summary>
                      <ul className="divide-y divide-[var(--fc-ui-divider)]">
                        {releasedExplanations.map(item => (
                          <li key={item.id} className="space-y-1 py-3">
                            <p className="font-semibold">{item.question_text}</p>
                            <p className="whitespace-pre-line">{item.explanation}</p>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              );
              if (primary) return <div key={w.key} className="mt-2 space-y-2" data-testid="insights-primary-practice">
                <h3 className="text-xl font-bold text-[var(--fc-ui-text)]">{title}</h3>
                {accuracy !== null && (
                  <p className="text-sm text-[var(--fc-ui-muted)]">
                    Độ chính xác bài gần nhất: <strong className="tabular-nums">{accuracy}%</strong>
                    <span> · {score?.score_correct}/{score?.score_total} câu đúng</span>
                  </p>
                )}
                {body}
              </div>;
              return <details key={w.key} className="border-t border-[var(--fc-ui-divider)]">
                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-2 text-sm font-semibold text-[var(--fc-ui-text)]">
                  <span>{title}</span>
                  <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--fc-ui-muted)]">
                    {readyCount > 0 ? `${readyCount} câu có thể luyện` : waitingForRelease && !nextLabel ? 'Chờ công bố' : 'Chờ mở ôn'}
                    <span aria-hidden="true">⌄</span>
                  </span>
                </summary>
                {body}
              </details>;
            };
            return ordered.length > 0 ? ordered.map((group, index) => renderGroup(group, index === 0)) :
              <div className="mt-3 space-y-2">
                <p className="text-sm text-[var(--fc-ui-muted)]">
                  {partHealthScores.some(part => part.level !== 'no_data')
                    ? 'Không có dạng bài nào cần luyện thêm lúc này.'
                    : 'Làm một bài chẩn đoán để biết nên luyện dạng nào trước.'}
                </p>
                <button type="button" onClick={() => setActiveTab('assignments')}
                  className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--fc-study-primary)] underline underline-offset-4">
                  Xem bài tập được giao <ArrowRight className="size-4" aria-hidden="true" />
                </button>
              </div>;
          })()}
        </section>

        {/* Keep long-term goals after actionable practice. */}
        <Suspense fallback={<WorkspacePanelSkeleton title="Đang tải Lộ trình mục tiêu..." />}>
          <MultiTrackRoadmapSection
            student={hubData.student}
            enrolledClasses={enrolledClasses}
            progressResult={progressResult}
            viewerRole="student"
            journeyRails={journeyRails}
            errorBank={ownErrorItems}
            speedReadingAttempts={speedAttempts}
            completedTasksCount={unifiedSummary.completedCount}
            writingCompletedCount={writingCompletedCount}
            speakingCompletedCount={speakingCompletedCount}
            clinicCompletedCount={clinicCompletedCount}
            readingCompletedCount={readingCompletedCount}
            recentExamAccuracyPct={cumulativeAccuracyPct}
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
        </Suspense>

      </div>
    )}
    </StudentErrorBoundary>
  );
}
