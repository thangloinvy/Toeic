import { ExerciseInstruction } from '../shared/ExerciseInstruction';
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MascotSuccessCheer } from '../mascots/MascotSuccessCheer';
import { MascotGuideTip } from '../mascots/MascotGuideTip';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Eye,
  Layers,
  PauseCircle,
  ShieldCheck,
  Sparkles,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AnswerOption,
  ErrorBankRecord,
  ErrorRedoTaskRecord,
  ListeningRedoWithSubmission,
  SpeedReadingAttemptRecord,
  StructureClinicSubmissionRecord,
  StudentRecord,
  VocabCardRecord,
} from '../../types';
import { dataService } from '../../services/dataService';
import { momentumService } from '../../services/modules/momentumService';
import type {
  DailyGuidedSessionPlan,
  DailyGuidedStageId,
  DailyPlannedVocabItem,
  DailySessionPersistedProgress,
  DailyStage2Payload,
  DailyStage3Payload,
} from '../../utils/dailySessionPlanner';
import {
  dailyCompletedCounts,
  loadDailySessionProgress,
  markDailySessionFinished,
  recordDailySessionItemDone,
} from '../../utils/dailySessionPlanner';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { getListeningOptionLabelText } from '../../utils/listeningMaskPolicy';
import {
  gradeShuffledSelection,
  shuffleQuestionOptions,
} from '../../utils/optionShuffler';
import { isRealHttpAudioUrl } from '../../utils/questionAudioResolver';
import {
  buildReasonVerificationChoices,
  type ReasonVerificationOption,
} from '../../utils/transferMasteryEngine';
import {
  buildLetterMaskHint,
  checkTypedVocabAnswer,
  isTypingKeyboardEventTarget,
  maskKeywordInSentence,
  resolveVocabReviewTelemetry,
  speakEnglishWord,
  type VocabGradeChoice,
} from '../../utils/vocabStudy';
import { InlineDiagnosticAudioPlayer } from '../ui/InlineDiagnosticAudioPlayer';
import { WorkspacePanelSkeleton } from '../ui/Skeleton';

const StudentTargetedRedoPlayer = lazyWithRetry(
  () =>
    import('./error-redo/StudentTargetedRedoPlayer').then((m) => ({
      default: m.StudentTargetedRedoPlayer,
    })),
  'StudentTargetedRedoPlayer'
);
const StudentListeningRedoPlayer = lazyWithRetry(
  () =>
    import('./listening-redo/StudentListeningRedoPlayer').then((m) => ({
      default: m.StudentListeningRedoPlayer,
    })),
  'StudentListeningRedoPlayer'
);
const StudentStructureClinicPlayer = lazyWithRetry(
  () =>
    import('../writing/clinic/StudentStructureClinicPlayer').then((m) => ({
      default: m.StudentStructureClinicPlayer,
    })),
  'StudentStructureClinicPlayer'
);
const SpeedReadingPlayer = lazyWithRetry(
  () =>
    import('../speed-reading/SpeedReadingPlayer').then((m) => ({
      default: m.SpeedReadingPlayer,
    })),
  'SpeedReadingPlayer'
);

type GuidedModalStep = DailyGuidedStageId | 'summary';

interface DailyGuidedSessionModalProps {
  open: boolean;
  initialMode?: 'run' | 'summary';
  plan: DailyGuidedSessionPlan;
  student: Pick<StudentRecord, 'id' | 'name'>;
  pin: string;
  allVocabCards: readonly VocabCardRecord[];
  onClose: () => void;
  onVocabCardsChange: (nextCards: VocabCardRecord[]) => void;
  onErrorBankAttemptRecorded: (
    errorBankId: string,
    isCorrect: boolean,
    updated?: {
      status: ErrorBankRecord['status'];
      consecutive_correct_count: number;
    }
  ) => void;
  onErrorRedoCompleted?: (task: ErrorRedoTaskRecord) => void;
  onListeningRedoUpdated?: (updated: ListeningRedoWithSubmission) => void;
  onStructureClinicSubmitted?: (sub: StructureClinicSubmissionRecord) => void;
  onSpeedAttemptSaved?: (attempt: SpeedReadingAttemptRecord) => void;
  onOpenExternalStage3Module?: (payload: DailyStage3Payload) => void;
  onSessionProgressChanged?: () => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function formatElapsedClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const DailyGuidedSessionModal: React.FC<DailyGuidedSessionModalProps> = ({
  open,
  initialMode = 'run',
  plan,
  student,
  pin,
  allVocabCards,
  onClose,
  onVocabCardsChange,
  onErrorBankAttemptRecorded,
  onErrorRedoCompleted,
  onListeningRedoUpdated,
  onStructureClinicSubmitted,
  onSpeedAttemptSaved,
  onOpenExternalStage3Module,
  onSessionProgressChanged,
  onNotify,
}) => {
  // Snapshot queue when modal opens so live state updates don't shift active indices mid-stage
  const [snapshot, setSnapshot] = useState<{
    dateKey: string;
    activeStageOrder: DailyGuidedStageId[];
    totalToday: number;
    stage1Items: DailyPlannedVocabItem[];
    stage2Payload: DailyStage2Payload;
    stage3Payload: DailyStage3Payload;
  } | null>(null);

  const [step, setStep] = useState<GuidedModalStep>('summary');
  const [showSuccessCheer, setShowSuccessCheer] = useState(false);
  const cheerSession = useRef<symbol | null>(null);
  useEffect(() => {
    cheerSession.current = open ? Symbol('daily-session') : null;
    setShowSuccessCheer(false);
    return () => { cheerSession.current = null; };
  }, [open, student.id, plan.dateKey]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Stage 1: Vocab SRS states
  const [vocabQueue, setVocabQueue] = useState<DailyPlannedVocabItem[]>([]);
  const [vocabIdx, setVocabIdx] = useState(0);
  const [vocabFlipped, setVocabFlipped] = useState(false);
  const [vocabLetterHintOpen, setVocabLetterHintOpen] = useState(false);
  const [vocabTipRequested, setVocabTipRequested] = useState(false);
  const [typedWord, setTypedWord] = useState('');
  const [typedStatus, setTypedStatus] = useState<'idle' | 'correct' | 'incorrect'>('idle');
  const [gradingVocab, setGradingVocab] = useState(false);

  // Stage 2: Error Bank inline states
  const [errorIdx, setErrorIdx] = useState(0);
  const [attemptSeed, setAttemptSeed] = useState(() => Date.now());
  const [selectedDisplayOpt, setSelectedDisplayOpt] = useState<AnswerOption | null>(null);
  const [errorPhase, setErrorPhase] = useState<
    'answering' | 'confirm_reason' | 'checked_correct' | 'checked_wrong'
  >('answering');
  const [reasonHint, setReasonHint] = useState<string | null>(null);
  const [savingErrorAttempt, setSavingErrorAttempt] = useState(false);
  const [stage2RedoDone, setStage2RedoDone] = useState(false);

  // Stage 3: Reflex completion flag
  const [stage3Done, setStage3Done] = useState(false);

  // Summary metrics
  const [persistedStats, setPersistedStats] = useState(() =>
    loadDailySessionProgress(student.id, plan.dateKey)
  );

  // Initialize snapshot when modal opens
  useEffect(() => {
    if (!open) {
      setSnapshot(null);
      return;
    }
    const order = plan.activeStages.map((s) => s.id);
    setSnapshot({
      dateKey: plan.dateKey,
      activeStageOrder: order,
      totalToday: plan.completedTodayTotal + plan.remainingTodayTotal,
      stage1Items: plan.stage1.items,
      stage2Payload: plan.stage2.payload,
      stage3Payload: plan.stage3.payload,
    });
    setVocabQueue(plan.stage1.items);
    setVocabIdx(0);
    setVocabFlipped(false);
    setVocabLetterHintOpen(plan.level === 'guided');
    setVocabTipRequested(false);
    setTypedWord('');
    setTypedStatus('idle');
    setGradingVocab(false);

    setErrorIdx(0);
    setAttemptSeed(Date.now());
    setSelectedDisplayOpt(null);
    setErrorPhase('answering');
    setReasonHint(null);
    setSavingErrorAttempt(false);
    setStage2RedoDone(false);
    setStage3Done(false);
    setElapsedSeconds(0);
    setPersistedStats(loadDailySessionProgress(student.id, plan.dateKey));

    if (initialMode === 'summary' || order.length === 0) {
      setStep('summary');
    } else {
      setStep(order[0]);
    }
  }, [open]);

  useEffect(() => {
    if (!open || step === 'summary') return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, step]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const syncProgressToCloud = useCallback(
    (stats: DailySessionPersistedProgress, isFinished = false, onConfirmed?: () => void) => {
      const completedTotal = dailyCompletedCounts(stats).total;
      const isAllClear = isFinished || Boolean(stats.finishedAtIso);
      const remainingTotal = isAllClear
        ? 0
        : Math.max(0, (snapshot?.totalToday ?? plan.remainingTodayTotal + plan.completedTodayTotal) - completedTotal);
      void momentumService
        .syncStudentDailySession({
          progress: stats,
          isAllClear,
          completedTotal,
          remainingTotal,
          budgetMinutes: plan.budget,
        })
        .then(() => onConfirmed?.())
        .catch(() => undefined);
    },
    [plan.budget, plan.remainingTodayTotal, plan.completedTodayTotal, snapshot?.totalToday]
  );

  const advanceToNextStageOrSummary = useCallback(
    (currentStageId: DailyGuidedStageId, allowCheer = true) => {
      const order = snapshot?.activeStageOrder ?? [];
      const curPos = order.indexOf(currentStageId);
      const nextStage = curPos >= 0 ? order[curPos + 1] : undefined;
      if (nextStage) {
        setStep(nextStage);
        return;
      }
      const dateKey = snapshot?.dateKey ?? plan.dateKey;
      const wasFinished = Boolean(loadDailySessionProgress(student.id, dateKey).finishedAtIso);
      const finished = markDailySessionFinished(student.id, dateKey);
      const session = cheerSession.current;
      setPersistedStats(finished);
      syncProgressToCloud(finished, true, () => {
        if (session && session === cheerSession.current && curPos >= 0 && allowCheer && !wasFinished) {
          setShowSuccessCheer(true);
        }
      });
      onSessionProgressChanged?.();
      setStep('summary');
    },
    [snapshot, plan.dateKey, student.id, syncProgressToCloud, onSessionProgressChanged]
  );

  // --------------------------------------------------------------------------
  // STAGE 1 HANDLERS (VOCAB SRS)
  // --------------------------------------------------------------------------
  const currentVocabItem = vocabQueue[vocabIdx] ?? null;

  const resetVocabCardUi = useCallback(() => {
    setVocabFlipped(false);
    setVocabLetterHintOpen(plan.level === 'guided');
    setVocabTipRequested(false);
    setTypedWord('');
    setTypedStatus('idle');
  }, [plan.level]);

  const handleCheckTypedWord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentVocabItem || !typedWord.trim()) return;
    const ok = checkTypedVocabAnswer(typedWord, currentVocabItem.card.word);
    setTypedStatus(ok ? 'correct' : 'incorrect');
    setVocabFlipped(true);
    speakEnglishWord(currentVocabItem.card.word);
  };

  const handleGradeVocabCard = useCallback(
    async (choice: VocabGradeChoice) => {
      if (!currentVocabItem || gradingVocab) return;
      setGradingVocab(true);
      const { card, plannedDirection } = currentVocabItem;
      const now = Date.now();
      let nextMastery = card.mastery_level;
      let nextReviewMs = now;

      if (choice === 'forgot') {
        nextMastery = 0;
        nextReviewMs = now + 5 * 60 * 1000;
      } else if (choice === 'hard') {
        nextMastery = Math.max(1, card.mastery_level);
        nextReviewMs = now + 24 * 60 * 60 * 1000;
      } else if (choice === 'good') {
        nextMastery = Math.min(5, card.mastery_level + 1);
        nextReviewMs = now + 3 * 24 * 60 * 60 * 1000;
      } else {
        nextMastery = Math.min(5, card.mastery_level + 1);
        const days = card.mastery_level >= 3 ? 14 : 7;
        nextReviewMs = now + days * 24 * 60 * 60 * 1000;
      }

      const nextReviewIso = new Date(nextReviewMs).toISOString();
      const telemetry = resolveVocabReviewTelemetry(
        choice,
        plannedDirection,
        typedStatus === 'idle' ? null : typedStatus
      );

      try {
        const updated = await dataService.gradeStudentVocabCard(
          card.id,
          pin.trim(),
          nextMastery,
          nextReviewIso,
          {
            direction: telemetry.direction,
            isCorrect: telemetry.isCorrect,
            gradeChoice: choice,
          }
        );

        const nextAllCards = allVocabCards.map((c) =>
          c.id === updated.id ? updated : c
        );
        onVocabCardsChange(nextAllCards);

        const nextQueue = [...vocabQueue];
        const repeated = vocabQueue.slice(0, vocabIdx).some(v => v.card.id === card.id);
        if (choice === 'forgot' && !repeated) {
          nextQueue.push({
            ...currentVocabItem,
            card: updated,
          });
          setVocabQueue(nextQueue);
        } else {
          const nextStats = recordDailySessionItemDone(
            student.id,
            snapshot?.dateKey ?? plan.dateKey,
            {
              vocabCardId: updated.id,
              vocabDirection: plannedDirection,
            }
          );
          setPersistedStats(nextStats);
          syncProgressToCloud(nextStats);
          onSessionProgressChanged?.();
        }

        if (vocabIdx + 1 < nextQueue.length) {
          setVocabIdx((i) => i + 1);
          resetVocabCardUi();
        } else {
          onNotify?.('Hoàn thành Chặng 1 · Khởi động Từ vựng!', 'success');
          advanceToNextStageOrSummary('vocab_warmup');
        }
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Không thể lưu tiến độ từ vựng.',
          'error'
        );
      } finally {
        setGradingVocab(false);
      }
    },
    [
      currentVocabItem,
      gradingVocab,
      typedStatus,
      pin,
      allVocabCards,
      onVocabCardsChange,
      vocabQueue,
      student.id,
      snapshot?.dateKey,
      plan.dateKey,
      onSessionProgressChanged,
      vocabIdx,
      resetVocabCardUi,
      onNotify,
      advanceToNextStageOrSummary,
    ]
  );

  // Keyboard shortcuts during Stage 1 Vocab
  useEffect(() => {
    if (!open || step !== 'vocab_warmup' || !currentVocabItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingKeyboardEventTarget(e.target)) return;
      if ((e.code === 'Space' || e.key === 'Enter') && !vocabFlipped) {
        e.preventDefault();
        setVocabFlipped(true);
        speakEnglishWord(currentVocabItem.card.word);
        return;
      }
      if (vocabFlipped && !gradingVocab) {
        if (e.key === '1') {
          e.preventDefault();
          void handleGradeVocabCard('forgot');
        } else if (e.key === '2') {
          e.preventDefault();
          void handleGradeVocabCard('hard');
        } else if (e.key === '3') {
          e.preventDefault();
          void handleGradeVocabCard('good');
        } else if (e.key === '4') {
          e.preventDefault();
          void handleGradeVocabCard('easy');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, step, currentVocabItem, vocabFlipped, gradingVocab, handleGradeVocabCard]);

  // --------------------------------------------------------------------------
  // STAGE 2 HANDLERS (ERROR BANK <= 5 QUESTIONS)
  // --------------------------------------------------------------------------
  const stage2BankItems = useMemo(
    () =>
      snapshot?.stage2Payload.mode === 'error_bank'
        ? snapshot.stage2Payload.items
        : [],
    [snapshot?.stage2Payload]
  );

  const currentErrorItem = stage2BankItems[errorIdx] ?? null;

  const currentErrorShuffleMap = useMemo(() => {
    if (!currentErrorItem) return null;
    return shuffleQuestionOptions({
      questionId: currentErrorItem.question_id ?? currentErrorItem.id,
      part: currentErrorItem.part,
      questionText: currentErrorItem.question_text,
      options: (currentErrorItem.options ?? {}) as Record<string, string>,
      correctOption: currentErrorItem.correct_option,
      previousWrongOption:
        currentErrorItem.last_selected_option ?? currentErrorItem.selected_option,
      enableShuffle: true,
      seed: `guided::${attemptSeed}::${currentErrorItem.id}::${errorIdx}`,
    });
  }, [currentErrorItem, attemptSeed, errorIdx]);

  const currentReasonPrompt = useMemo(() => {
    if (!currentErrorItem || errorPhase !== 'confirm_reason') return null;
    return buildReasonVerificationChoices(currentErrorItem);
  }, [currentErrorItem, errorPhase]);

  const handleSubmitErrorOption = async () => {
    if (!currentErrorItem || !selectedDisplayOpt || savingErrorAttempt) return;
    const graded = currentErrorShuffleMap
      ? gradeShuffledSelection(
          selectedDisplayOpt,
          currentErrorShuffleMap.displayToOriginal,
          currentErrorItem.correct_option
        )
      : {
          selectedOriginalKey: selectedDisplayOpt,
          isCorrect: selectedDisplayOpt === currentErrorItem.correct_option,
        };

    if (graded.isCorrect) {
      setErrorPhase('confirm_reason');
      setReasonHint(null);
      return;
    }

    setSavingErrorAttempt(true);
    try {
      const res = await dataService.recordErrorReviewAttempt(
        pin,
        currentErrorItem.id,
        false,
        false,
        { selectedOption: graded.selectedOriginalKey ?? selectedDisplayOpt }
      );
      onErrorBankAttemptRecorded(currentErrorItem.id, false, {
        status: res.status ?? 'reviewing',
        consecutive_correct_count: res.consecutive_correct_count ?? 0,
      });
      const nextStats = recordDailySessionItemDone(
        student.id,
        snapshot?.dateKey ?? plan.dateKey,
        {
          errorBankId: currentErrorItem.id,
          errorLockedResolved: false,
        }
      );
      setPersistedStats(nextStats);
      syncProgressToCloud(nextStats);
      onSessionProgressChanged?.();
      setErrorPhase('checked_wrong');
    } catch {
      onNotify?.('Chưa lưu được kết quả. Hãy thử lại khi có mạng.', 'error');
    } finally {
      setSavingErrorAttempt(false);
    }
  };

  const handleConfirmErrorReason = async (opt: ReasonVerificationOption) => {
    if (!currentErrorItem || savingErrorAttempt) return;
    if (!opt.isCorrect) {
      setReasonHint('Chưa đúng quy tắc/bẫy trọng tâm của câu này — em đọc lại lựa chọn nhé!');
      return;
    }

    const selectedOriginalKey =
      currentErrorShuffleMap && selectedDisplayOpt
        ? currentErrorShuffleMap.displayToOriginal[selectedDisplayOpt] ?? selectedDisplayOpt
        : selectedDisplayOpt;

    setSavingErrorAttempt(true);
    setReasonHint(null);
    try {
      const res = await dataService.recordErrorReviewAttempt(
        pin,
        currentErrorItem.id,
        true,
        true,
        { selectedOption: selectedOriginalKey }
      );
      onErrorBankAttemptRecorded(currentErrorItem.id, true, {
        status: res.status ?? 'resolved',
        consecutive_correct_count:
          res.consecutive_correct_count ??
          (currentErrorItem.consecutive_correct_count ?? 0) + 1,
      });
      const nextStats = recordDailySessionItemDone(
        student.id,
        snapshot?.dateKey ?? plan.dateKey,
        {
          errorBankId: currentErrorItem.id,
          errorLockedResolved: true,
        }
      );
      setPersistedStats(nextStats);
      syncProgressToCloud(nextStats);
      onSessionProgressChanged?.();
      setErrorPhase('checked_correct');
    } catch {
      onNotify?.('Chưa lưu được kết quả. Hãy thử lại khi có mạng.', 'error');
    } finally {
      setSavingErrorAttempt(false);
    }
  };

  const handleNextErrorQuestion = () => {
    if (errorIdx + 1 < stage2BankItems.length) {
      setErrorIdx((i) => i + 1);
      setSelectedDisplayOpt(null);
      setErrorPhase('answering');
      setReasonHint(null);
    } else {
      onNotify?.('Hoàn thành Chặng 2 · Khóa Lỗi Cũ!', 'success');
      advanceToNextStageOrSummary('error_lock');
    }
  };

  if (!open || !snapshot) return null;

  const done = dailyCompletedCounts(persistedStats).total;
  const total = Math.max(done, snapshot.totalToday);
  const started = Date.parse(persistedStats.startedAtIso ?? '');
  const finished = Date.parse(persistedStats.finishedAtIso ?? '');
  const sessionSeconds = initialMode === 'summary'
    ? (finished >= started ? Math.round((finished - started) / 1000) : null)
    : elapsedSeconds;

  return (
    <div
      className="fixed inset-0 z-50 bg-fc-rail/75 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Phiên ôn tập · ${plan.budget} phút`}
    >
      <div className="bg-[var(--fc-ui-paper)] w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-4xl sm:rounded-[26px] shadow-2xl border border-fc-divider flex flex-col overflow-hidden">
        {/* Top Guided Stepper Bar */}
        <header className="bg-white border-b border-fc-divider px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-xs">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-extrabold text-fc-text">
                Phiên học {plan.budget} phút Hôm nay
              </div>
              <div className="text-[11px] font-semibold text-fc-muted flex items-center gap-2 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {sessionSeconds === null ? '—' : formatElapsedClock(sessionSeconds)}
                </span>
                <span>·</span>
                <span>{student.name}</span>
              </div>
            </div>
          </div>

          {/* 3-Stage Visual Breadcrumb */}
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {plan.stages.map((st) => {
              const isCurrent = step === st.id;
              const isDone =
                step === 'summary'
                  ? st.status === 'completed'
                  : snapshot.activeStageOrder.includes(st.id) &&
                    snapshot.activeStageOrder.indexOf(step) >
                      snapshot.activeStageOrder.indexOf(st.id);
              return (
                <div
                  key={st.id}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap ${
                    st.status === 'skipped' && !isCurrent
                      ? 'bg-fc-workspace text-fc-muted border-fc-divider line-through'
                      : isCurrent
                        ? 'bg-fc-primary text-white border-fc-primary shadow-2xs'
                        : isDone
                          ? 'bg-fc-success-bg text-fc-success-ink border-fc-success/30'
                          : 'bg-white text-fc-muted border-fc-divider'
                  }`}
                >
                  <span>
                    {st.stageNumber}. {st.shortLabel}
                  </span>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-fc-divider bg-white hover:bg-fc-workspace text-xs font-bold text-fc-text"
          >
            {step === 'summary' ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>Đóng</span>
              </>
            ) : (
              <>
                <PauseCircle className="w-3.5 h-3.5 text-fc-pending" />
                <span>Tạm dừng</span>
              </>
            )}
          </button>
        </header>

        {total > 0 && (
          <div className="flex shrink-0 items-center gap-3 bg-white px-4 py-2 sm:px-6">
            <span className="text-xs font-semibold tabular-nums text-fc-text">Đã ôn {done}/{total} mục</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-fc-workspace" role="progressbar"
              aria-label="Mục ôn hôm nay" aria-valuemin={0} aria-valuenow={done} aria-valuemax={total}>
              <div className="fc-session-fill h-full origin-left rounded-full bg-fc-primary"
                style={{ transform: `scaleX(${done / total})` }} />
            </div>
          </div>
        )}

        {/* Scrollable Stage Body */}
        <div data-session-body className="flex-1 overflow-y-auto p-4 sm:p-6">
          {/* ================================================================
              CHẶNG 1: KHỞI ĐỘNG TỪ VỰNG SRS (<= 10 THẺ)
             ================================================================ */}
          {step === 'vocab_warmup' && currentVocabItem ? (
            <div className="max-w-2xl mx-auto space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-fc-selected border border-fc-selected-border text-xs font-extrabold text-fc-pressed">
                  <Layers className="w-3.5 h-3.5" />
                  <span>
                    Chặng 1/3 · Thẻ {vocabIdx + 1}/{vocabQueue.length}
                  </span>
                </span>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-bold border ${
                    currentVocabItem.plannedDirection === 'vi_media_to_en'
                      ? 'bg-fc-selected text-fc-pressed border-fc-selected-border'
                      : 'bg-fc-workspace text-fc-text border-fc-divider'
                  }`}
                >
                  {currentVocabItem.plannedDirection === 'vi_media_to_en'
                    ? 'Chiều chủ động: Nghĩa Việt → Bật từ EN'
                    : 'Chiều nhận diện: Tiếng Anh → Nghĩa Việt'}
                </span>
              </div>

              <div className="bg-white rounded-3xl border border-fc-divider shadow-sm p-6 sm:p-8 space-y-5">
                {currentVocabItem.plannedDirection === 'vi_media_to_en' ? (
                  <>
                    <div className="space-y-2 text-center">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-fc-primary">
                        {currentVocabItem.isLaggingActiveRecall
                          ? 'Từ cần tăng phản xạ chủ động'
                          : 'Nhớ nhanh từ tiếng Anh tương ứng'}
                      </div>
                      <h3 className="text-2xl sm:text-3xl font-extrabold text-fc-text">
                        {currentVocabItem.card.toeic_meaning}
                      </h3>
                      {currentVocabItem.card.part_of_speech ? (
                        <span className="inline-block px-2.5 py-0.5 rounded-full bg-fc-workspace text-fc-muted text-xs font-semibold">
                          {currentVocabItem.card.part_of_speech}
                        </span>
                      ) : null}
                    </div>

                    {currentVocabItem.card.example_sentence ? (
                      <div className="p-3.5 rounded-2xl bg-fc-workspace border border-fc-divider text-sm text-fc-text text-center leading-relaxed">
                        “
                        {vocabFlipped
                          ? currentVocabItem.card.example_sentence
                          : maskKeywordInSentence(
                              currentVocabItem.card.example_sentence,
                              currentVocabItem.card.word
                            )}
                        ”
                      </div>
                    ) : null}

                    {!vocabFlipped ? (
                      <div className="space-y-3">
                        <form onSubmit={handleCheckTypedWord} className="flex gap-2">
                          <input
                            type="text"
                            value={typedWord}
                            onChange={(e) => setTypedWord(e.target.value)}
                            placeholder="Gõ thử từ tiếng Anh (tùy chọn)..."
                            className="flex-1 px-4 py-2.5 rounded-xl border border-fc-divider text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-fc-primary"
                          />
                          <button
                            type="submit"
                            className="px-4 py-2.5 rounded-xl bg-fc-rail hover:bg-fc-rail-hover text-white text-xs font-bold"
                          >
                            Kiểm tra
                          </button>
                        </form>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            {vocabLetterHintOpen && vocabTipRequested && <MascotGuideTip />}
                            <button
                              type="button"
                              aria-expanded={vocabLetterHintOpen}
                              onClick={() => {
                                setVocabTipRequested(!vocabLetterHintOpen);
                                setVocabLetterHintOpen(!vocabLetterHintOpen);
                              }}
                              className="text-left text-xs font-bold text-fc-hover hover:underline"
                            >
                              {vocabLetterHintOpen
                                ? `Gợi ý chữ cái: ${buildLetterMaskHint(currentVocabItem.card.word)}`
                                : '💡 Mở gợi ý chữ cái đầu'}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setVocabFlipped(true);
                              speakEnglishWord(currentVocabItem.card.word);
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-fc-primary hover:bg-fc-hover text-white text-xs font-extrabold"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Lật đáp án (Space)</span>
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <>
                    <div className="space-y-2 text-center">
                      <div className="flex items-center justify-center gap-2.5">
                        <h3 className="text-3xl font-extrabold text-fc-text">
                          {currentVocabItem.card.word}
                        </h3>
                        <button
                          type="button"
                          onClick={() => speakEnglishWord(currentVocabItem.card.word)}
                          className="w-9 h-9 rounded-full bg-fc-selected hover:bg-fc-selected-border text-fc-hover inline-flex items-center justify-center"
                          aria-label="Nghe phát âm"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                      </div>
                      {currentVocabItem.card.part_of_speech ? (
                        <span className="inline-block px-2.5 py-0.5 rounded-full bg-fc-workspace text-fc-muted text-xs font-semibold">
                          {currentVocabItem.card.part_of_speech}
                        </span>
                      ) : null}
                      {currentVocabItem.card.example_sentence ? (
                        <p className="text-sm text-fc-muted italic pt-1">
                          “{currentVocabItem.card.example_sentence}”
                        </p>
                      ) : null}
                    </div>

                    {!vocabFlipped ? (
                      <div className="text-center pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setVocabFlipped(true);
                            speakEnglishWord(currentVocabItem.card.word);
                          }}
                          className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-fc-primary hover:bg-fc-hover text-white text-sm font-extrabold"
                        >
                          <Eye className="w-4 h-4" />
                          <span>Lật xem nghĩa TOEIC (Space)</span>
                        </button>
                      </div>
                    ) : null}
                  </>
                )}

                {vocabFlipped ? (
                  <div className="pt-4 border-t border-fc-divider space-y-4">
                    <div className="rounded-2xl bg-fc-selected/70 border border-fc-selected-border p-4 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xl font-extrabold text-fc-pressed">
                            {currentVocabItem.card.word}
                          </span>
                          <button
                            type="button"
                            onClick={() => speakEnglishWord(currentVocabItem.card.word)}
                            className="p-1.5 rounded-lg bg-white text-fc-hover border border-fc-selected-border"
                            aria-label="Phát âm lại"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {typedStatus !== 'idle' ? (
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                              typedStatus === 'correct'
                                ? 'bg-fc-success-bg text-fc-success-ink'
                                : 'bg-fc-error-bg text-fc-error'
                            }`}
                          >
                            {typedStatus === 'correct'
                              ? '✓ Gõ chính xác'
                              : `Gõ chưa khớp (${typedWord})`}
                          </span>
                        ) : null}
                      </div>
                      <div className="text-sm font-bold text-fc-text">
                        Nghĩa TOEIC: {currentVocabItem.card.toeic_meaning}
                      </div>
                      {currentVocabItem.card.common_trap_meaning ? (
                        <div className="text-xs text-fc-pending font-medium">
                          Bẫy thường nhầm: {currentVocabItem.card.common_trap_meaning}
                        </div>
                      ) : null}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(
                        [
                          { id: 'forgot', label: 'Quên (1)', sub: '5 phút', cls: 'bg-fc-error-bg hover:bg-fc-error/15 border-fc-error/30 text-fc-error' },
                          { id: 'hard', label: 'Khó (2)', sub: '1 ngày', cls: 'bg-fc-pending-bg hover:bg-fc-mark border-fc-pending/30 text-fc-pending' },
                          { id: 'good', label: 'Nhớ được (3)', sub: '3 ngày', cls: 'bg-fc-success-bg hover:bg-fc-success/15 border-fc-success/30 text-fc-success-ink' },
                          { id: 'easy', label: 'Rất chắc (4)', sub: '7–14 ngày', cls: 'bg-fc-selected hover:bg-fc-selected-border border-fc-selected-border text-fc-pressed' },
                        ] as const
                      ).map((btn) => (
                        <button
                          key={btn.id}
                          type="button"
                          disabled={gradingVocab}
                          onClick={() => void handleGradeVocabCard(btn.id)}
                          className={`p-3 rounded-2xl border text-center transition-colors disabled:opacity-50 ${btn.cls}`}
                        >
                          <div className="text-xs font-extrabold">{btn.label}</div>
                          <div className="text-[11px] opacity-80 mt-0.5">{btn.sub}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* ================================================================
              CHẶNG 2: KHÓA LỖI CŨ (<= 5 CÂU ERROR BANK HOẶC 1 ERROR REDO)
             ================================================================ */}
          {step === 'error_lock' ? (
            snapshot.stage2Payload.mode === 'error_redo' ? (
              <div className="space-y-3">
                {stage2RedoDone ? (
                  <div className="rounded-2xl bg-fc-success-bg border border-fc-success/30 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-sm font-bold text-fc-success-ink">
                      ✓ Đã hoàn thành gói làm lại câu yếu!
                    </div>
                    <button
                      type="button"
                      onClick={() => advanceToNextStageOrSummary('error_lock')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-fc-success hover:bg-fc-success-ink text-white text-xs font-extrabold"
                    >
                      <span>Sang chặng tiếp theo</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                ) : null}
                <Suspense fallback={<WorkspacePanelSkeleton title="Đang mở gói câu yếu..." />}>
                  <StudentTargetedRedoPlayer
                    task={snapshot.stage2Payload.task}
                    student={student}
                    onCompleted={(res) => {
                      setStage2RedoDone(true);
                      const nextStats = recordDailySessionItemDone(
                        student.id,
                        snapshot.dateKey,
                        {
                          stage2TaskId: res.task.id,
                          errorBankId: `redo-task:${res.task.id}`,
                          errorLockedResolved: res.upgradedCount > 0,
                        }
                      );
                      setPersistedStats(nextStats);
                      onSessionProgressChanged?.();
                      onErrorRedoCompleted?.(res.task);
                    }}
                    onExit={onClose}
                    onNotify={onNotify}
                  />
                </Suspense>
              </div>
            ) : currentErrorItem && currentErrorShuffleMap ? (
              <div className="max-w-3xl mx-auto space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-fc-error-bg border border-fc-error/30 text-xs font-extrabold text-fc-error">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>
                      Chặng 2/3 · Câu {errorIdx + 1}/{stage2BankItems.length} · Part {currentErrorItem.part}
                    </span>
                  </span>
                  <span className="text-xs font-semibold text-fc-muted">
                    Đáp án đã tự động đảo chống nhớ vẹt vị trí
                  </span>
                </div>

                {plan.level === 'guided' && errorPhase === 'answering' && (
                  <p className="rounded-xl bg-fc-selected p-3 text-sm text-fc-pressed">
                    {currentErrorItem.part <= 4
                      ? <ExerciseInstruction en="Listen for the main idea. Watch out for misleading answers that repeat words from the recording."
                          vi="Nghe ý chính rồi loại đáp án lặp từ gây nhiễu." />
                      : currentErrorItem.part === 7
                        ? <ExerciseInstruction en="Find a sentence in the passage that supports your answer before you choose."
                            vi="Tìm câu có bằng chứng trong đoạn văn trước khi chọn." />
                        : <ExerciseInstruction en="Check the parts of speech and verb tenses on both sides of the blank."
                            vi="Xác định từ loại và thì của động từ ở hai bên chỗ trống." />}
                  </p>
                )}
                <div className="bg-white rounded-3xl border border-fc-divider shadow-sm p-5 sm:p-7 space-y-4">
                  {currentErrorItem.audio_url && isRealHttpAudioUrl(currentErrorItem.audio_url) ? (
                    <InlineDiagnosticAudioPlayer
                      src={currentErrorItem.audio_url}
                      label={`Audio Part ${currentErrorItem.part}`}
                    />
                  ) : null}

                  {currentErrorItem.passage_text ? (
                    <div className="max-h-56 overflow-y-auto p-4 rounded-2xl bg-fc-workspace border border-fc-divider text-sm text-fc-text leading-relaxed whitespace-pre-wrap">
                      {currentErrorItem.passage_text}
                    </div>
                  ) : null}

                  {currentErrorItem.question_text ? (
                    <div className="text-base font-bold text-fc-text leading-relaxed">
                      {currentErrorItem.question_text}
                    </div>
                  ) : null}

                  <div className="space-y-2">
                    {currentErrorShuffleMap.entries.map((entry) => {
                      const isPicked = selectedDisplayOpt === entry.displayLetter;
                      const isOrigCorrect =
                        entry.originalKey === currentErrorItem.correct_option;
                      const isChecked =
                        errorPhase === 'checked_correct' || errorPhase === 'checked_wrong';
                      const labelText = getListeningOptionLabelText(
                        currentErrorItem.part,
                        entry.displayLetter,
                        entry.cleanText,
                        !isChecked
                      );
                      return (
                        <button
                          key={entry.displayLetter}
                          type="button"
                          disabled={errorPhase !== 'answering'}
                          onClick={() => setSelectedDisplayOpt(entry.displayLetter)}
                          className={`w-full text-left px-4 py-3 rounded-2xl border text-sm font-semibold transition-all flex items-start gap-3 ${
                            isChecked
                              ? isOrigCorrect
                                ? 'bg-fc-success-bg border-fc-success text-fc-success-ink'
                                : isPicked
                                  ? 'bg-fc-error-bg border-fc-error text-fc-error'
                                  : 'bg-white border-fc-divider text-fc-muted'
                              : isPicked
                                ? 'bg-fc-selected border-fc-primary text-fc-pressed ring-2 ring-fc-selected-border'
                                : 'bg-white hover:bg-fc-workspace border-fc-divider text-fc-text'
                          }`}
                        >
                          <span className="w-6 h-6 rounded-full bg-fc-workspace text-fc-text text-xs font-extrabold inline-flex items-center justify-center shrink-0 mt-0.5">
                            {entry.displayLetter}
                          </span>
                          <span className="flex-1">{labelText}</span>
                        </button>
                      );
                    })}
                  </div>

                  {errorPhase === 'answering' ? (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        disabled={!selectedDisplayOpt || savingErrorAttempt}
                        onClick={() => void handleSubmitErrorOption()}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-fc-rail hover:bg-fc-rail-hover disabled:opacity-40 text-white text-xs font-extrabold"
                      >
                        <span>Kiểm tra đáp án</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  ) : null}

                  {errorPhase === 'confirm_reason' && currentReasonPrompt ? (
                    <div className="rounded-2xl bg-fc-success-bg/70 border border-fc-success/30 p-4 space-y-3">
                      <div className="text-xs font-extrabold text-fc-success-ink">
                        ✓ Chọn đúng đáp án! {currentReasonPrompt.promptTitle}
                      </div>
                      {reasonHint ? (
                        <div className="text-xs font-bold text-fc-error">{reasonHint}</div>
                      ) : null}
                      <div className="space-y-2">
                        {currentReasonPrompt.options.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={savingErrorAttempt}
                            onClick={() => void handleConfirmErrorReason(opt)}
                            className="w-full text-left px-3.5 py-2.5 rounded-xl bg-white hover:bg-fc-success-bg/60 border border-fc-success/30 text-xs font-semibold text-fc-text"
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {(errorPhase === 'checked_correct' || errorPhase === 'checked_wrong') ? (
                    <div
                      className={`rounded-2xl p-4 border space-y-2.5 ${
                        errorPhase === 'checked_correct'
                          ? 'bg-fc-success-bg border-fc-success/30'
                          : 'bg-fc-error-bg border-fc-error/30'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs font-extrabold">
                        {errorPhase === 'checked_correct' ? (
                          <>
                            <CheckCircle2 className="w-4 h-4 text-fc-success" />
                            <span className="text-fc-success-ink">
                              Đã khóa câu lỗi cũ (Resolved)!
                            </span>
                          </>
                        ) : (
                          <>
                            <XCircle className="w-4 h-4 text-fc-error" />
                            <span className="text-fc-error">
                              Chưa chính xác — câu này giữ lại để ôn tiếp sau 24h.
                            </span>
                          </>
                        )}
                      </div>
                      {currentErrorItem.explanation ? (
                        <p className="text-xs text-fc-text leading-relaxed whitespace-pre-wrap">
                          {currentErrorItem.explanation}
                        </p>
                      ) : null}
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleNextErrorQuestion}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-fc-rail hover:bg-fc-rail-hover text-white text-xs font-extrabold"
                        >
                          <span>
                            {errorIdx + 1 < stage2BankItems.length
                              ? 'Câu tiếp theo'
                              : 'Sang chặng tiếp theo'}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null
          ) : null}

          {/* ================================================================
              CHẶNG 3: PHẢN XẠ NGHE / CẤU TRÚC / ĐỌC NHANH
             ================================================================ */}
          {step === 'reflex_boost' ? (
            <div className="space-y-3">
              {snapshot.stage3Payload.mode === 'listening_redo' ? (
                <>
                  <div className="rounded-2xl bg-fc-selected border border-fc-selected-border px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-fc-pressed">
                      Chặng 3/3 · Mục tiêu gọn nhẹ hôm nay: hoàn thành{' '}
                      <b>{snapshot.stage3Payload.targetQuestionIds.length} câu Nghe 2 bước</b>{' '}
                      (em có thể dừng sang Tổng kết ngay khi xong mục tiêu).
                    </div>
                    {stage3Done ? (
                      <button
                        type="button"
                        onClick={() => advanceToNextStageOrSummary('reflex_boost')}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-fc-success hover:bg-fc-success-ink text-white text-xs font-extrabold"
                      >
                        <span>Hoàn tất &amp; Xem Tổng kết</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    ) : null}
                  </div>
                  <Suspense fallback={<WorkspacePanelSkeleton title="Đang mở Nghe 2 bước..." />}>
                    <StudentListeningRedoPlayer
                      initialRecord={snapshot.stage3Payload.record}
                      studentId={student.id}
                      studentName={student.name}
                      onExit={onClose}
                      onRecordUpdated={(updated) => {
                        onListeningRedoUpdated?.(updated);
                        if (snapshot.stage3Payload.mode !== 'listening_redo') return;
                        const pMap = updated.submission?.item_progress ?? {};
                        const passedTargets =
                          snapshot.stage3Payload.targetQuestionIds.filter((qid) => {
                            const p = pMap[qid];
                            return Boolean(p?.step1_passed && p?.step2_passed);
                          });
                        if (passedTargets.length > 0) {
                          const keys = passedTargets.map(
                            (qid) => `lr:${updated.task.id}:${qid}`
                          );
                          const nextStats = recordDailySessionItemDone(
                            student.id,
                            snapshot.dateKey,
                            { stage3ItemIds: keys }
                          );
                          setPersistedStats(nextStats);
                          onSessionProgressChanged?.();
                        }
                        if (
                          passedTargets.length >=
                          snapshot.stage3Payload.targetQuestionIds.length
                        ) {
                          setStage3Done(true);
                          onNotify?.(
                            'Đã hoàn thành mục tiêu Chặng 3! Bấm "Hoàn tất & Xem Tổng kết" để chốt phiên học.',
                            'success'
                          );
                        }
                      }}
                      onNotify={onNotify}
                    />
                  </Suspense>
                </>
              ) : snapshot.stage3Payload.mode === 'structure_clinic' ? (
                <Suspense fallback={<WorkspacePanelSkeleton title="Đang mở Phòng khám Cấu trúc..." />}>
                  <StudentStructureClinicPlayer
                    clinic={snapshot.stage3Payload.clinic}
                    student={student}
                    pinCode={pin}
                    onBack={onClose}
                    onSubmitted={(sub) => {
                      const nextStats = recordDailySessionItemDone(
                        student.id,
                        snapshot.dateKey,
                        { stage3ItemIds: [`clinic:${sub.clinic_id}`] }
                      );
                      setPersistedStats(nextStats);
                      onSessionProgressChanged?.();
                      onStructureClinicSubmitted?.(sub);
                      advanceToNextStageOrSummary('reflex_boost');
                    }}
                    onNotify={onNotify}
                  />
                </Suspense>
              ) : snapshot.stage3Payload.mode === 'speed_reading' ? (
                <Suspense fallback={<WorkspacePanelSkeleton title="Đang mở bài Đọc nhanh..." />}>
                  <SpeedReadingPlayer
                    task={snapshot.stage3Payload.task}
                    studentId={student.id}
                    studentName={student.name}
                    pinCode={pin}
                    attemptContext="homework"
                    onExit={onClose}
                    onAttemptSaved={(attempt) => {
                      const nextStats = recordDailySessionItemDone(
                        student.id,
                        snapshot.dateKey,
                        { stage3ItemIds: [`speed:${attempt.task_id}`] }
                      );
                      setPersistedStats(nextStats);
                      syncProgressToCloud(nextStats);
                      onSessionProgressChanged?.();
                      onSpeedAttemptSaved?.(attempt);
                      advanceToNextStageOrSummary('reflex_boost');
                    }}
                    onNotify={onNotify}
                  />
                </Suspense>
              ) : snapshot.stage3Payload.mode === 'reading_redo' ||
                snapshot.stage3Payload.mode === 'video_worksheet' ||
                snapshot.stage3Payload.mode === 'writing_rewrite' ||
                snapshot.stage3Payload.mode === 'speaking_redo' ? (
                (() => {
                  const extPayload = snapshot.stage3Payload;
                  const meta =
                    extPayload.mode === 'reading_redo'
                      ? {
                          badge: 'Đọc mở rộng · Cần làm lại',
                          itemKey: `reading:${extPayload.bookId}`,
                          title: extPayload.title,
                          hint: extPayload.nextSectionTitle
                            ? `Chương ưu tiên: ${extPayload.nextSectionTitle}`
                            : 'Mở sách Đọc mở rộng để hoàn thành phần bài đang chờ.',
                        }
                      : extPayload.mode === 'video_worksheet'
                        ? {
                            badge: 'Phiếu Video / Văn bản',
                            itemKey: `video:${extPayload.assignmentId}`,
                            title: extPayload.title,
                            hint: 'Mở phiếu bài tập Video để xem lại và hoàn thành câu trả lời.',
                          }
                        : extPayload.mode === 'writing_rewrite'
                          ? {
                              badge: 'IELTS Writing · Sửa Bản 2',
                              itemKey: `writing:${extPayload.taskId}`,
                              title: extPayload.title,
                              hint: 'Mở phòng IELTS Writing để xem nhận xét của giáo viên và sửa câu lỗi.',
                            }
                          : {
                              badge: 'Speaking & Shadowing',
                              itemKey: `speaking:${extPayload.taskId}`,
                              title: extPayload.title,
                              hint: 'Mở phòng Luyện Nói để thu âm bổ sung theo góp ý của giáo viên.',
                            };
                  return (
                    <div className="max-w-xl mx-auto rounded-2xl bg-white border border-fc-divider p-6 shadow-xs space-y-4">
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-fc-selected text-fc-pressed border border-fc-selected-border">
                        Chặng 3/3 · {meta.badge}
                      </span>
                      <div className="space-y-1">
                        <h3 className="text-lg font-extrabold text-fc-text">
                          {meta.title}
                        </h3>
                        <p className="text-xs text-fc-muted leading-relaxed">
                          {meta.hint}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5 pt-2">
                        {onOpenExternalStage3Module ? (
                          <button
                            type="button"
                            onClick={() => {
                              const nextStats = recordDailySessionItemDone(
                                student.id,
                                snapshot.dateKey,
                                { stage3ItemIds: [meta.itemKey] }
                              );
                              const finished = markDailySessionFinished(
                                student.id,
                                snapshot.dateKey
                              );
                              setPersistedStats(finished);
                              syncProgressToCloud(nextStats, true);
                              onSessionProgressChanged?.();
                              onOpenExternalStage3Module(extPayload);
                            }}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-fc-rail hover:bg-fc-rail-hover text-white text-xs font-extrabold"
                          >
                            <span>Mở bài ngay &amp; Ghi nhận Chặng 3</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => {
                            const nextStats = recordDailySessionItemDone(
                              student.id,
                              snapshot.dateKey,
                              { stage3ItemIds: [meta.itemKey] }
                            );
                            setPersistedStats(nextStats);
                            syncProgressToCloud(nextStats);
                            onSessionProgressChanged?.();
                            advanceToNextStageOrSummary('reflex_boost', false);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-fc-divider bg-white hover:bg-fc-workspace text-fc-text text-xs font-bold"
                        >
                          <span>Đánh dấu đã xem &amp; Sang Tổng kết</span>
                        </button>
                      </div>
                    </div>
                  );
                })()
              ) : null}
            </div>
          ) : null}

          {/* ================================================================
              MÀN HÌNH TỔNG KẾT PHIÊN HỌC HÔM NAY
             ================================================================ */}
          {step === 'summary' ? (
            <div className="max-w-xl mx-auto py-4 text-center space-y-6">
              {showSuccessCheer ? <MascotSuccessCheer /> : (
                <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white mx-auto flex items-center justify-center shadow-lg">
                  <Award className="w-8 h-8" />
                </div>
              )}
              <div className="space-y-1.5">
                <h3 className="text-2xl font-extrabold text-fc-text">
                  Hoàn thành xuất sắc phiên học hôm nay!
                </h3>
                <p className="text-sm text-fc-muted">
                  Những từ chưa nhớ sẽ trở lại theo lịch ôn. Em có thể nghỉ hoặc chọn học thêm.
                </p>
              </div>

              <div className="fc-session-results grid grid-cols-2 gap-3 text-left sm:grid-cols-4">
                <div className="rounded-2xl bg-white border border-fc-divider p-3">
                  <div className="text-xs font-bold text-fc-muted">Từ vựng SRS đã ôn</div>
                  <div className="mt-1 text-2xl font-extrabold text-fc-hover tabular-nums">
                    {persistedStats.vocabReviewedCount} từ
                  </div>
                  <div className="text-xs text-fc-muted mt-0.5 tabular-nums">
                    {persistedStats.vocabActiveRecallCount} từ bật Việt→Anh
                  </div>
                </div>
                <div className="rounded-2xl bg-white border border-fc-divider p-3">
                  <div className="text-xs font-bold text-fc-muted">Câu lỗi đã khóa</div>
                  <div className="mt-1 text-2xl font-extrabold text-fc-success-ink tabular-nums">
                    {persistedStats.errorsLockedCount} câu
                  </div>
                  <div className="text-xs text-fc-muted mt-0.5">
                    Đã chốt quy tắc
                  </div>
                </div>
                <div className="rounded-2xl bg-white border border-fc-divider p-3">
                  <div className="text-xs font-bold text-fc-muted">Chặng phản xạ</div>
                  <div className="mt-1 text-2xl font-extrabold text-fc-hover tabular-nums">
                    {persistedStats.reflexCompletedCount} mục
                  </div>
                </div>
                <div className="rounded-2xl bg-white border border-fc-divider p-3">
                  <div className="text-xs font-bold text-fc-muted">Thời gian phiên</div>
                  <div className="mt-1 text-xl font-extrabold text-fc-text tabular-nums">
                    {sessionSeconds === null ? '—' : formatElapsedClock(sessionSeconds)}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-fc-rail hover:bg-fc-rail-hover text-white text-sm font-extrabold shadow-sm"
              >
                <CheckCircle2 className="w-4 h-4 text-fc-success" />
                <span>Hoàn tất &amp; Về Cổng Học sinh</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
