import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  Gauge,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Target,
  Timer,
  Zap,
} from 'lucide-react';
import {
  SPEED_READING_MODE_META,
  SpeedReadingAttemptContext,
  SpeedReadingAttemptRecord,
  SpeedReadingModeId,
  SpeedReadingScanSubmissionItem,
  SpeedReadingTaskRecord,
  SpeedReadingUnitMode,
} from '../../types';
import { speedReadingService } from '../../services/modules/speedReadingService';
import {
  calculateWpm,
  computeChunkDurationMs,
  evaluateReadingFluency,
  getActiveSequence,
  resolveStudentPacerStartWpm,
  segmentIntoLines,
  segmentIntoSemanticChunks,
  splitIntoSentences,
} from '../../utils/speedReadingEngine';
import { StudentFontScaleControl } from '../student/StudentFontScaleControl';
import {
  LucianQuestionFeedbackButton,
  LucianSentenceFocus,
  LucianStepper,
  LucianStepItem,
} from '../ui/lucian';

interface SpeedReadingPlayerProps {
  task: SpeedReadingTaskRecord;
  studentId: string;
  studentName?: string;
  pinCode: string;
  attemptContext?: SpeedReadingAttemptContext;
  onExit: () => void;
  onAttemptSaved?: (attempt: SpeedReadingAttemptRecord) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

type TimedPhase = 'ready' | 'reading' | 'suspicious_guard' | 'quiz' | 'result';
type ScanPhase = 'preview_prompt' | 'scanning' | 'graded';

export const SpeedReadingPlayer: React.FC<SpeedReadingPlayerProps> = ({
  task,
  studentId,
  studentName,
  pinCode,
  attemptContext = 'homework',
  onExit,
  onAttemptSaved,
  onNotify,
}) => {
  const sequence = useMemo(
    () => getActiveSequence(task.enabled_modes),
    [task.enabled_modes]
  );

  const [stageIdx, setStageIdx] = useState(0);
  const [completedAll, setCompletedAll] = useState(false);
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [savingResult, setSavingResult] = useState(false);
  const [savedAttempt, setSavedAttempt] = useState<SpeedReadingAttemptRecord | null>(
    null
  );

  // ---------------- Mode A: Guided Pacer ----------------
  const [unitMode, setUnitMode] = useState<SpeedReadingUnitMode>(
    task.pacer_config?.unit_mode ?? 'chunk'
  );
  const initialPacerEstimate = useMemo(
    () =>
      resolveStudentPacerStartWpm({
        pacerConfig: task.pacer_config,
        cefrLevel: task.cefr_level,
      }),
    [task.cefr_level, task.pacer_config]
  );
  const [pacerWpm, setPacerWpm] = useState<number>(initialPacerEstimate.initialWpm);
  const [pacerMaxWpm, setPacerMaxWpm] = useState<number>(initialPacerEstimate.initialWpm);
  const pacerMaxWpmRef = useRef<number>(initialPacerEstimate.initialWpm);
  const [autoWpmNote, setAutoWpmNote] = useState<string | null>(
    task.pacer_config?.pacer_mode === 'auto'
      ? `Tự động: ${initialPacerEstimate.initialWpm} WPM (mốc CEFR ${task.cefr_level})`
      : null
  );
  const pacerManuallyAdjustedRef = useRef(false);
  const [pacerPlaying, setPacerPlaying] = useState(false);
  const [pacerIndex, setPacerIndex] = useState(0);
  const [pacerRoundsDone, setPacerRoundsDone] = useState(0);
  const [pacerFocusView, setPacerFocusView] = useState(false);

  // ---------------- Mode B: Timed WPM + Closed-Book Quiz ----------------
  const [timedPhase, setTimedPhase] = useState<TimedPhase>('ready');
  const [readingStartedAt, setReadingStartedAt] = useState<number | null>(null);
  const [readingSeconds, setReadingSeconds] = useState<number | null>(null);
  const readingSecondsRef = useRef<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const lastSubmitOverridesRef = useRef<{
    compCorrect?: number;
    readingSec?: number | null;
    quizAns?: Record<string, 'A' | 'B' | 'C' | 'D'>;
    scanAns?: SpeedReadingScanSubmissionItem[];
    scanRes?: Array<{ correct: boolean; reactionSec: number }>;
  } | undefined>(undefined);
  const [elapsedSecondsDisplay, setElapsedSecondsDisplay] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, 'A' | 'B' | 'C' | 'D'>>({});
  const [showReviewPassage, setShowReviewPassage] = useState(false);
  const [comprehensionCorrect, setComprehensionCorrect] = useState(0);

  // ---------------- Mode C: Skim & Scan Countdown ----------------
  const [scanItemIdx, setScanItemIdx] = useState(0);
  const [scanPhase, setScanPhase] = useState<ScanPhase>('preview_prompt');
  const [promptCountdown, setPromptCountdown] = useState(3);
  const [scanRemainingSec, setScanRemainingSec] = useState(
    task.scan_items[0]?.time_limit_seconds ?? 20
  );
  const [scanPickedIdx, setScanPickedIdx] = useState<number | null>(null);
  const [scanResults, setScanResults] = useState<
    Array<{ correct: boolean; reactionSec: number }>
  >([]);
  const [scanSubmissions, setScanSubmissions] = useState<
    SpeedReadingScanSubmissionItem[]
  >([]);

  const hasClientQuizKeys = useMemo(
    () => task.comprehension_questions.every((q) => Boolean(q.correct_option)),
    [task.comprehension_questions]
  );
  const hasClientScanKeys = useMemo(
    () => task.scan_items.every((si) => typeof si.target_sentence_index === 'number'),
    [task.scan_items]
  );

  const submittedOnceRef = useRef(false);

  const currentMode: SpeedReadingModeId | null = completedAll
    ? null
    : sequence[stageIdx] ?? null;

  // Track visibility changes (anti-tab-switch metric)
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && !completedAll) {
        setTabSwitchCount((c) => c + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [completedAll]);

  // Chunks for Mode A
  const pacerChunks = useMemo(() => {
    return unitMode === 'line'
      ? segmentIntoLines(task.passage_text, 10)
      : segmentIntoSemanticChunks(task.passage_text, task.custom_chunks);
  }, [task.passage_text, task.custom_chunks, unitMode]);

  const sentences = useMemo(
    () => splitIntoSentences(task.passage_text),
    [task.passage_text]
  );

  // Personalize starting WPM for auto-mode Guided Pacer from student's own Speed Lab + Extensive Reading WPM history
  useEffect(() => {
    if (task.pacer_config?.pacer_mode !== 'auto' || !sequence.includes('guided_pacer')) {
      return;
    }
    let active = true;
    void speedReadingService
      .getStudentReadingWpmBaseline(pinCode, studentId)
      .then((baseline) => {
        if (!active || pacerManuallyAdjustedRef.current) return;
        const resolved = resolveStudentPacerStartWpm({
          pacerConfig: task.pacer_config,
          cefrLevel: task.cefr_level,
          speedReadingWpms: baseline.speedReadingWpms,
          extensiveReadingWpms: baseline.extensiveReadingWpms,
        });
        setPacerWpm(resolved.initialWpm);
        setPacerMaxWpm(resolved.initialWpm);
        pacerMaxWpmRef.current = resolved.initialWpm;
        setAutoWpmNote(
          resolved.source === 'student_history'
            ? `Tự động: ${resolved.initialWpm} WPM (trung bình ${resolved.sampleCount} bài đọc gần nhất của em)`
            : `Tự động: ${resolved.initialWpm} WPM (mốc CEFR ${task.cefr_level} — tự cập nhật sau lần đọc đầu)`
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pinCode, sequence, studentId, task.cefr_level, task.id, task.pacer_config]);

  // Advance Pacer timer
  useEffect(() => {
    if (currentMode !== 'guided_pacer' || !pacerPlaying || pacerChunks.length === 0) {
      return;
    }
    const ch = pacerChunks[pacerIndex];
    if (!ch) {
      setPacerPlaying(false);
      return;
    }
    const ms = computeChunkDurationMs(ch.wordCount, pacerWpm, ch.endsSentence);
    const t = window.setTimeout(() => {
      if (pacerIndex + 1 < pacerChunks.length) {
        setPacerIndex((prev) => prev + 1);
      } else {
        setPacerPlaying(false);
        setPacerRoundsDone((r) => r + 1);
      }
    }, ms);
    return () => window.clearTimeout(t);
  }, [currentMode, pacerPlaying, pacerIndex, pacerChunks, pacerWpm]);

  // Background clock for Mode B (subtle indicator)
  useEffect(() => {
    if (currentMode !== 'timed_wpm' || timedPhase !== 'reading' || !readingStartedAt) {
      return;
    }
    const interval = window.setInterval(() => {
      setElapsedSecondsDisplay(Math.floor((Date.now() - readingStartedAt) / 1000));
    }, 500);
    return () => window.clearInterval(interval);
  }, [currentMode, timedPhase, readingStartedAt]);

  // Mode C: 3-second prompt preview before opening passage
  useEffect(() => {
    if (currentMode !== 'skim_scan' || scanPhase !== 'preview_prompt') return;
    if (task.scan_items.length === 0) return;

    if (promptCountdown <= 0) {
      setScanPhase('scanning');
      setScanRemainingSec(task.scan_items[scanItemIdx]?.time_limit_seconds ?? 20);
      return;
    }
    const t = window.setTimeout(() => {
      setPromptCountdown((c) => c - 1);
    }, 1000);
    return () => window.clearTimeout(t);
  }, [currentMode, scanPhase, promptCountdown, scanItemIdx, task.scan_items]);

  // Mode C: Countdown during scanning
  useEffect(() => {
    if (currentMode !== 'skim_scan' || scanPhase !== 'scanning') return;
    const activeItem = task.scan_items[scanItemIdx];
    if (!activeItem) return;

    if (scanRemainingSec <= 0) {
      setScanPhase('graded');
      setScanPickedIdx(null);
      setScanResults((prev) => [
        ...prev,
        { correct: false, reactionSec: activeItem.time_limit_seconds },
      ]);
      setScanSubmissions((prev) => [
        ...prev,
        {
          id: activeItem.id,
          picked_sentence_index: null,
          reaction_sec: activeItem.time_limit_seconds,
        },
      ]);
      return;
    }

    const t = window.setTimeout(() => {
      setScanRemainingSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(t);
  }, [currentMode, scanPhase, scanRemainingSec, scanItemIdx, task.scan_items]);

  const updatePacerSpeed = (next: number) => {
    pacerManuallyAdjustedRef.current = true;
    const clamped = Math.max(80, Math.min(400, next));
    setPacerWpm(clamped);
    setPacerMaxWpm((prev) => {
      const m = Math.max(prev, clamped);
      pacerMaxWpmRef.current = m;
      return m;
    });
  };

  const finishWholeSequence = async (overrides?: {
    compCorrect?: number;
    readingSec?: number | null;
    quizAns?: Record<string, 'A' | 'B' | 'C' | 'D'>;
    scanAns?: SpeedReadingScanSubmissionItem[];
    scanRes?: Array<{ correct: boolean; reactionSec: number }>;
  }) => {
    setCompletedAll(true);
    if (submittedOnceRef.current) return;
    submittedOnceRef.current = true;
    lastSubmitOverridesRef.current = overrides;
    setSaveError(null);

    const finalCompCorrect = overrides?.compCorrect ?? comprehensionCorrect;
    const finalReadingSeconds =
      overrides?.readingSec ??
      readingSecondsRef.current ??
      readingSeconds ??
      (sequence.includes('timed_wpm') && readingStartedAt
        ? Math.max(0.5, (Date.now() - readingStartedAt) / 1000)
        : null);
    if (finalReadingSeconds !== null && readingSecondsRef.current === null) {
      readingSecondsRef.current = finalReadingSeconds;
      setReadingSeconds(finalReadingSeconds);
    }
    const finalQuizAns = overrides?.quizAns ?? quizAnswers;
    const finalScanAns = overrides?.scanAns ?? scanSubmissions;
    const finalScanRes = overrides?.scanRes ?? scanResults;
    const scanCorrectCount = finalScanRes.filter((r) => r.correct).length;
    const scanAvgSec =
      finalScanAns.length > 0
        ? finalScanAns.reduce((acc, r) => acc + r.reaction_sec, 0) / finalScanAns.length
        : finalScanRes.length > 0
          ? finalScanRes.reduce((acc, r) => acc + r.reactionSec, 0) / finalScanRes.length
          : 0;

    setSavingResult(true);
    try {
      const attempt = await speedReadingService.submitAttempt({
        pinCode,
        task,
        studentId,
        attemptContext,
        pacerMaxWpm: sequence.includes('guided_pacer')
          ? Math.round(pacerMaxWpmRef.current || pacerMaxWpm)
          : null,
        readingSeconds: sequence.includes('timed_wpm') ? finalReadingSeconds : null,
        quizAnswers: sequence.includes('timed_wpm') ? finalQuizAns : {},
        scanAnswers: sequence.includes('skim_scan') ? finalScanAns : [],
        comprehensionCorrect: sequence.includes('timed_wpm') ? finalCompCorrect : 0,
        comprehensionTotal: sequence.includes('timed_wpm')
          ? task.comprehension_questions.length
          : 0,
        scanCorrect: sequence.includes('skim_scan') ? scanCorrectCount : 0,
        scanTotal: sequence.includes('skim_scan') ? task.scan_items.length : 0,
        scanAvgSeconds: scanAvgSec,
        tabSwitchCount,
      });
      setSavedAttempt(attempt);
      setSaveError(null);
      setComprehensionCorrect(attempt.comprehension_correct);
      onAttemptSaved?.(attempt);
      onNotify?.('Đã lưu kết quả luyện Đọc nhanh vào hồ sơ của em!', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Không thể lưu kết quả Đọc nhanh.';
      submittedOnceRef.current = false;
      setSaveError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setSavingResult(false);
    }
  };

  const advanceToNextStage = (overrides?: {
    compCorrect?: number;
    readingSec?: number | null;
    quizAns?: Record<string, 'A' | 'B' | 'C' | 'D'>;
    scanAns?: SpeedReadingScanSubmissionItem[];
    scanRes?: Array<{ correct: boolean; reactionSec: number }>;
  }) => {
    if (stageIdx + 1 < sequence.length) {
      const nextMode = sequence[stageIdx + 1];
      setStageIdx(stageIdx + 1);
      if (nextMode === 'skim_scan') {
        setScanItemIdx(0);
        setScanPhase('preview_prompt');
        setPromptCountdown(3);
      }
      if (nextMode === 'timed_wpm') {
        setTimedPhase('ready');
      }
    } else {
      void finishWholeSequence(overrides);
    }
  };

  // Mode B handlers
  const handleStartTimedReading = () => {
    setReadingStartedAt(Date.now());
    setReadingSeconds(null);
    readingSecondsRef.current = null;
    setElapsedSecondsDisplay(0);
    setTimedPhase('reading');
  };

  const handleFinishTimedReading = () => {
    if (!readingStartedAt) return;
    const sec = Math.max(0.5, (Date.now() - readingStartedAt) / 1000);
    readingSecondsRef.current = sec;
    setReadingSeconds(sec);
    const { isSuspicious } = calculateWpm(task.word_count, sec);
    if (isSuspicious) {
      setTimedPhase('suspicious_guard');
    } else if (task.comprehension_questions.length > 0) {
      setTimedPhase('quiz');
    } else if (!hasClientQuizKeys) {
      advanceToNextStage({ readingSec: sec, quizAns: {} });
    } else {
      setTimedPhase('result');
    }
  };

  const handleSubmitClosedBookQuiz = () => {
    if (!hasClientQuizKeys) {
      advanceToNextStage({ quizAns: quizAnswers });
      return;
    }
    let correct = 0;
    for (const q of task.comprehension_questions) {
      if (quizAnswers[q.id] === q.correct_option) {
        correct++;
      }
    }
    setComprehensionCorrect(correct);
    setTimedPhase('result');
  };

  // Mode C handlers
  const handlePickScanSentence = (sentenceIndex: number) => {
    if (scanPhase !== 'scanning') return;
    const item = task.scan_items[scanItemIdx];
    if (!item) return;

    const spent = Math.max(1, item.time_limit_seconds - scanRemainingSec);
    const isCorrect =
      typeof item.target_sentence_index === 'number' &&
      sentenceIndex === item.target_sentence_index;
    setScanPickedIdx(sentenceIndex);
    setScanPhase('graded');
    setScanResults((prev) => [...prev, { correct: isCorrect, reactionSec: spent }]);
    setScanSubmissions((prev) => [
      ...prev,
      { id: item.id, picked_sentence_index: sentenceIndex, reaction_sec: spent },
    ]);
  };

  const handleNextScanItem = () => {
    if (scanItemIdx + 1 < task.scan_items.length) {
      setScanItemIdx((i) => i + 1);
      setScanPhase('preview_prompt');
      setPromptCountdown(3);
      setScanPickedIdx(null);
    } else {
      advanceToNextStage({ scanAns: scanSubmissions, scanRes: scanResults });
    }
  };

  // Group pacer chunks by paragraph
  const pacerParagraphs = useMemo(() => {
    const map = new Map<number, typeof pacerChunks>();
    for (const ch of pacerChunks) {
      const list = map.get(ch.paragraphIndex) ?? [];
      list.push(ch);
      map.set(ch.paragraphIndex, list);
    }
    return Array.from(map.entries());
  }, [pacerChunks]);

  const currentTimedWpm = useMemo(() => {
    if (!readingSeconds) return { wpm: 0, isSuspicious: false };
    return calculateWpm(task.word_count, readingSeconds);
  }, [task.word_count, readingSeconds]);

  const currentCompPct = useMemo(() => {
    if (task.comprehension_questions.length === 0) return 0;
    return Math.round(
      (comprehensionCorrect / task.comprehension_questions.length) * 100
    );
  }, [comprehensionCorrect, task.comprehension_questions.length]);

  const fluency = useMemo(
    () =>
      evaluateReadingFluency({
        wpm: currentTimedWpm.wpm,
        targetWpm: task.pacer_config?.target_wpm ?? 220,
        comprehensionPct: currentCompPct,
        isSuspicious: currentTimedWpm.isSuspicious,
      }),
    [currentTimedWpm, task.pacer_config?.target_wpm, currentCompPct]
  );

  return (
    <div className="student-portal-root bg-white border-2 border-slate-200 rounded-2xl shadow-xs overflow-hidden">
      {/* Player Header & Sequence Stepper */}
      <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onExit}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-bold bg-white border border-slate-300 text-slate-800 hover:bg-slate-100"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại</span>
          </button>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              {task.title}
            </h2>
            <div className="text-sm text-slate-700">
              {task.word_count} từ • Mục tiêu {task.pacer_config?.target_wpm ?? 220} WPM •{' '}
              {task.cefr_level}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LucianQuestionFeedbackButton
            compact
            moduleType="speed_reading"
            containerId={task.id}
            containerTitle={task.title}
            itemId={currentMode ?? 'overview'}
            itemLabel={
              completedAll
                ? `${task.title} (Tổng kết)`
                : currentMode === 'guided_pacer'
                  ? `Chặng Pacer`
                  : currentMode === 'timed_wpm'
                    ? `Chặng Đo WPM (${timedPhase})`
                    : `Chặng Skim & Scan (${scanItemIdx + 1}/${task.scan_items.length})`
            }
            studentId={studentId}
            studentName={studentName}
            contextSnapshot={{
              currentMode,
              timedPhase,
              scanItemIdx,
              cefrLevel: task.cefr_level,
              passageExcerpt: task.passage_text.slice(0, 400),
            }}
          />
          <StudentFontScaleControl compact />
        </div>

        <div className="w-full pt-2 border-t border-[var(--ux-border)]">
          <LucianStepper
            steps={sequence.map((m, idx): LucianStepItem => {
              const meta = SPEED_READING_MODE_META[m];
              const isDone = completedAll || idx < stageIdx;
              return {
                id: m,
                label: `Chặng ${idx + 1}: ${meta.shortLabel}`,
                shortLabel: `C${idx + 1}: ${meta.shortLabel}`,
                unlocked: isDone || idx === stageIdx,
                completed: isDone,
              };
            })}
            activeIndex={completedAll ? Math.max(0, sequence.length - 1) : stageIdx}
          />
        </div>
      </div>

      {/* Stage Body */}
      <div className="p-5 sm:p-6">
        {completedAll ? (
          (() => {
            const finalCompCorrect = savedAttempt?.comprehension_correct ?? comprehensionCorrect;
            const finalCompPct = savedAttempt
              ? Math.round(Number(savedAttempt.comprehension_pct ?? 0))
              : currentCompPct;
            const finalWpm = savedAttempt?.wpm_score ?? currentTimedWpm.wpm;
            const finalScanCorrect =
              savedAttempt?.scan_correct ?? scanResults.filter((r) => r.correct).length;
            const finalScanTotal =
              savedAttempt?.scan_total ?? task.scan_items.length;
            const finalScanAvgSec = savedAttempt
              ? Number(savedAttempt.scan_avg_seconds ?? 0).toFixed(1)
              : scanResults.length > 0
                ? (
                    scanResults.reduce((s, r) => s + r.reactionSec, 0) /
                    scanResults.length
                  ).toFixed(1)
                : '0';
            const finalFluency = evaluateReadingFluency({
              wpm: finalWpm,
              targetWpm: task.pacer_config?.target_wpm ?? 220,
              comprehensionPct: finalCompPct,
              isSuspicious: savedAttempt?.is_suspicious_wpm ?? currentTimedWpm.isSuspicious,
            });
            const compReviewList = savedAttempt?.comprehension_review ?? [];
            const scanReviewList = savedAttempt?.scan_review ?? [];

            return (
          <div className="max-w-3xl mx-auto space-y-5 py-2">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h3 className="text-xl font-extrabold text-slate-900">
                Hoàn thành Trạm Đọc nhanh!
              </h3>
              <p className="text-xs text-slate-500">
                {savingResult
                  ? 'Đang chấm điểm & đồng bộ kết quả trên máy chủ...'
                  : saveError
                    ? 'Chưa thể lưu kết quả lên máy chủ — em hãy bấm Thử lưu lại để gửi tốc độ đọc cho giáo viên!'
                    : savedAttempt
                      ? 'Toàn bộ chỉ số WPM & độ hiểu đã được máy chủ chấm và lưu vào biểu đồ tiến độ.'
                      : 'Chưa xác nhận được trạng thái lưu từ máy chủ.'}
              </p>
              {saveError ? (
                <div className="max-w-lg mx-auto mt-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2">
                  <div><b>Lỗi lưu kết quả:</b> {saveError}</div>
                  <button
                    type="button"
                    disabled={savingResult}
                    onClick={() => void finishWholeSequence(lastSubmitOverridesRef.current)}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Thử lưu lại</span>
                  </button>
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {sequence.includes('guided_pacer') && (
                <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/60">
                  <div className="text-[11px] font-semibold text-indigo-700">
                    Nhịp mắt Pacer cao nhất
                  </div>
                  <div className="text-2xl font-extrabold text-indigo-950 mt-1 tabular-nums">
                    {pacerMaxWpm} WPM
                  </div>
                </div>
              )}
              {sequence.includes('timed_wpm') && (
                <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/60">
                  <div className="text-[11px] font-semibold text-emerald-800">
                    Tốc độ đo được &amp; Hiểu bài
                  </div>
                  <div className="text-2xl font-extrabold text-emerald-950 mt-1 tabular-nums">
                    {finalWpm} WPM · {finalCompPct}%
                  </div>
                  <div className="text-[11px] text-emerald-800">
                    Đúng {finalCompCorrect}/{savedAttempt?.comprehension_total ?? task.comprehension_questions.length} câu hiểu bài
                  </div>
                </div>
              )}
              {sequence.includes('skim_scan') && (
                <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/60">
                  <div className="text-[11px] font-semibold text-amber-800">
                    Skim &amp; Scan
                  </div>
                  <div className="text-2xl font-extrabold text-amber-950 mt-1 tabular-nums">
                    {finalScanCorrect}/{finalScanTotal} câu
                  </div>
                  <div className="text-[11px] text-amber-800">
                    Phản xạ TB: {finalScanAvgSec}s/câu
                  </div>
                </div>
              )}
            </div>

            {sequence.includes('timed_wpm') && (
              <div className={`p-4 rounded-xl border ${finalFluency.badgeClass}`}>
                <div className="text-sm font-extrabold">{finalFluency.title}</div>
                <p className="text-xs mt-1 leading-relaxed">{finalFluency.feedback}</p>
              </div>
            )}

            {(compReviewList.length > 0 || scanReviewList.length > 0) && (
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-extrabold text-slate-900">
                    Xem lại Đáp án &amp; Giải thích chi tiết
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowReviewPassage((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>
                      {showReviewPassage
                        ? 'Ẩn đoạn văn đối chiếu'
                        : 'Mở xem lại đoạn văn đối chiếu'}
                    </span>
                  </button>
                </div>

                {showReviewPassage && (
                  <div className="p-4 sm:p-5 rounded-xl border border-slate-200 bg-slate-50 text-sm leading-relaxed text-slate-800">
                    <LucianSentenceFocus
                      text={task.passage_text}
                      defaultEnabled={false}
                      compactHeader
                    />
                  </div>
                )}

                {compReviewList.map((q, qIdx) => (
                  <div
                    key={q.id || qIdx}
                    className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                      q.is_correct
                        ? 'bg-emerald-50 border-emerald-200'
                        : 'bg-rose-50 border-rose-200'
                    }`}
                  >
                    <div className="font-bold text-slate-900">
                      Câu hiểu bài {qIdx + 1}: {q.question}
                    </div>
                    <div>
                      Em chọn: <b>{q.selected_option ?? '—'}</b> · Đáp án đúng:{' '}
                      <b>{q.correct_option || '—'}</b>
                    </div>
                    {q.explanation ? (
                      <div className="text-slate-700">{q.explanation}</div>
                    ) : null}
                  </div>
                ))}

                {scanReviewList.map((sr, sIdx) => {
                  const targetSentence =
                    sr.target_sentence_index >= 0
                      ? sentences[sr.target_sentence_index]?.text
                      : undefined;
                  return (
                    <div
                      key={sr.id || sIdx}
                      className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                        sr.is_correct
                          ? 'bg-emerald-50 border-emerald-200'
                          : 'bg-rose-50 border-rose-200'
                      }`}
                    >
                      <div className="font-bold text-slate-900">
                        Câu Scan {sIdx + 1}: {sr.prompt}
                      </div>
                      <div>
                        Em chọn:{' '}
                        <b>
                          {sr.picked_sentence_index !== null &&
                          sr.picked_sentence_index !== undefined
                            ? `Câu [${sr.picked_sentence_index + 1}]`
                            : 'Hết giờ'}
                        </b>{' '}
                        · Đáp án chuẩn:{' '}
                        <b>
                          {sr.target_sentence_index >= 0
                            ? `Câu [${sr.target_sentence_index + 1}]`
                            : '—'}
                        </b>
                      </div>
                      {targetSentence ? (
                        <div className="text-slate-800 bg-white/70 px-2.5 py-1.5 rounded-lg border border-slate-200/80">
                          “{targetSentence}”
                        </div>
                      ) : null}
                      {sr.explanation ? (
                        <div className="text-slate-700">{sr.explanation}</div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={onExit}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold"
              >
                Về danh sách bài Đọc nhanh
              </button>
            </div>
          </div>
            );
          })()
        ) : currentMode === 'guided_pacer' ? (
          <div className="space-y-5">
            {/* Pacer Toolbar */}
            {autoWpmNote ? (
              <div className="px-3.5 py-2 rounded-xl bg-emerald-50/80 border border-emerald-200 text-xs text-emerald-900 font-medium">
                {autoWpmNote} · Em có thể tăng/giảm tự do bất cứ lúc nào.
              </div>
            ) : null}
            <div className="p-4 rounded-2xl bg-indigo-50/60 border border-indigo-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!pacerPlaying && pacerIndex >= pacerChunks.length - 1) {
                      setPacerIndex(0);
                    }
                    setPacerPlaying((p) => !p);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  {pacerPlaying ? (
                    <>
                      <Pause className="w-4 h-4" />
                      <span>Tạm dừng</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" />
                      <span>Chạy nhịp mắt</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPacerPlaying(false);
                    setPacerIndex(0);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold bg-white border border-indigo-200 text-indigo-800 hover:bg-indigo-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Đọc lại</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    updatePacerSpeed(pacerWpm + 30);
                    setPacerIndex(0);
                    setPacerPlaying(true);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Đọc lượt 2 tăng tốc (+30 WPM)</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-indigo-200 bg-white overflow-hidden text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setPacerPlaying(false);
                      setPacerIndex(0);
                      setUnitMode('chunk');
                    }}
                    className={`px-2.5 py-1.5 ${
                      unitMode === 'chunk'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Cụm 3–5 từ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPacerPlaying(false);
                      setPacerIndex(0);
                      setUnitMode('line');
                    }}
                    className={`px-2.5 py-1.5 ${
                      unitMode === 'line'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Cả dòng
                  </button>
                </div>

                <div className="flex items-center gap-1 bg-white border border-indigo-200 rounded-xl px-2 py-1">
                  <button
                    type="button"
                    onClick={() => updatePacerSpeed(pacerWpm - 25)}
                    className="px-1.5 py-0.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded"
                  >
                    -25
                  </button>
                  <button
                    type="button"
                    onClick={() => updatePacerSpeed(pacerWpm - 10)}
                    className="px-1.5 py-0.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded"
                  >
                    -10
                  </button>
                  <span className="px-2 text-xs font-extrabold text-indigo-700 tabular-nums">
                    {pacerWpm} WPM
                  </span>
                  <button
                    type="button"
                    onClick={() => updatePacerSpeed(pacerWpm + 10)}
                    className="px-1.5 py-0.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded"
                  >
                    +10
                  </button>
                  <button
                    type="button"
                    onClick={() => updatePacerSpeed(pacerWpm + 25)}
                    className="px-1.5 py-0.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded"
                  >
                    +25
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPacerPlaying(false);
                    setPacerFocusView((v) => !v);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                    pacerFocusView
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                      : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                  }`}
                >
                  🎯 Tập trung từng câu
                </button>
              </div>
            </div>

            {pacerFocusView ? (
              <div className="p-5 sm:p-6 rounded-2xl border border-indigo-200 bg-white">
                <LucianSentenceFocus
                  text={task.passage_text}
                  defaultEnabled
                  compactHeader
                />
              </div>
            ) : (
              /* Dimmed passage with glowing active chunk */
              <div className="p-6 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-5 text-lg sm:text-xl leading-loose select-none">
              {pacerParagraphs.map(([pIdx, pChunks]) => (
                <p key={pIdx}>
                  {pChunks.map((ch) => {
                    const active = ch.index === pacerIndex;
                    return (
                      <span
                        key={ch.index}
                        onClick={() => setPacerIndex(ch.index)}
                        className={`inline mr-1.5 px-1 rounded transition-opacity duration-150 cursor-pointer ${
                          active
                            ? 'opacity-100 bg-indigo-600 text-white font-semibold shadow-2xs'
                            : 'opacity-20 hover:opacity-50 text-slate-900'
                        }`}
                      >
                        {ch.text}
                      </span>
                    );
                  })}
                </p>
              ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <span className="text-sm text-slate-700">
                Đã luyện <b>{pacerRoundsDone}</b> lượt · Tốc độ tối đa phiên này:{' '}
                <b>{pacerMaxWpm} WPM</b>
              </span>
              <button
                type="button"
                onClick={() => {
                  setPacerPlaying(false);
                  advanceToNextStage();
                }}
                className="min-h-[48px] inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-bold"
              >
                <span>
                  {stageIdx + 1 < sequence.length
                    ? 'Sang chặng tiếp theo'
                    : 'Hoàn tất luyện tập'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : currentMode === 'timed_wpm' ? (
          <div className="space-y-5">
            {timedPhase === 'ready' && (
              <div className="max-w-xl mx-auto text-center space-y-4 py-8">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
                  <Gauge className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-extrabold text-slate-900">
                  Sẵn sàng đo tốc độ WPM &amp; Trả lời câu hỏi (Đóng văn bản)
                </h3>
                <p className="text-base text-slate-700 leading-relaxed">
                  Đoạn văn có tổng cộng <b>{task.word_count} từ</b>. Khi em bấm{' '}
                  <b>Hoàn thành đọc</b>, văn bản sẽ <b>khóa và ẩn ngay lập tức</b> để kiểm tra trí nhớ ý chính!
                </p>
                <button
                  type="button"
                  onClick={handleStartTimedReading}
                  className="min-h-[50px] inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-bold"
                >
                  <Play className="w-5 h-5" />
                  <span>Bắt đầu đọc</span>
                </button>
              </div>
            )}

            {timedPhase === 'reading' && (
              <div className="space-y-5">
                <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
                  <span className="font-semibold text-emerald-900 inline-flex items-center gap-1.5">
                    <Timer className="w-4 h-4 text-emerald-600" />
                    Đang bấm giờ ngầm... Hãy đọc trôi chảy và nắm ý chính ({elapsedSecondsDisplay}s)
                  </span>
                  <button
                    type="button"
                    onClick={handleFinishTimedReading}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                  >
                    Hoàn thành đọc
                  </button>
                </div>

                <div className="p-6 rounded-2xl border border-slate-200 bg-white space-y-4 text-base sm:text-lg leading-relaxed text-slate-800">
                  {task.passage_text
                    .split(/\n\s*\n+|\r?\n/)
                    .filter(Boolean)
                    .map((para, idx) => (
                      <p key={idx}>{para}</p>
                    ))}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleFinishTimedReading}
                    className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
                  >
                    <Lock className="w-4 h-4" />
                    <span>Hoàn thành đọc &amp; Đóng văn bản</span>
                  </button>
                </div>
              </div>
            )}

            {timedPhase === 'suspicious_guard' && (
              <div className="max-w-lg mx-auto p-6 rounded-2xl border border-rose-300 bg-rose-50 space-y-4 text-center">
                <AlertTriangle className="w-10 h-10 text-rose-600 mx-auto" />
                <h3 className="text-base font-extrabold text-rose-950">
                  Tốc độ bất thường: {currentTimedWpm.wpm} WPM (&gt; 600 WPM)
                </h3>
                <p className="text-xs text-rose-800 leading-relaxed">
                  Em vừa bấm Hoàn thành đọc sau {readingSeconds?.toFixed(1)} giây. Để đo đúng năng lực đọc hiểu, hãy đọc kỹ từ đầu đến cuối nhé!
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleStartTimedReading}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                  >
                    Đọc lại nghiêm túc
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTimedPhase(
                        task.comprehension_questions.length > 0 ? 'quiz' : 'result'
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-white border border-rose-300 text-rose-800 text-xs font-semibold hover:bg-rose-100"
                  >
                    Tiếp tục (gắn cờ WPM bất thường)
                  </button>
                </div>
              </div>
            )}

            {timedPhase === 'quiz' && (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-slate-900 text-white flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <Lock className="w-4 h-4 text-amber-400" />
                    Văn bản đã được ẩn hoàn toàn để đo độ hiểu thực tế!
                  </span>
                  <span className="font-mono font-bold text-emerald-300">
                    Tốc độ đọc vừa rồi: {currentTimedWpm.wpm} WPM
                  </span>
                </div>

                {task.comprehension_questions.map((q, qIdx) => (
                  <div
                    key={q.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-bold text-slate-900">
                        Câu {qIdx + 1}: {q.question}
                      </div>
                      <LucianQuestionFeedbackButton
                        compact
                        moduleType="speed_reading"
                        containerId={task.id}
                        containerTitle={task.title}
                        itemId={q.id}
                        itemLabel={`Câu hiểu bài ${qIdx + 1}`}
                        studentId={studentId}
                        studentName={studentName}
                        contextSnapshot={{
                          stage: 'timed_wpm_quiz',
                          questionNumber: qIdx + 1,
                          question: q.question,
                          options: q.options,
                          selectedOption: quizAnswers[q.id] ?? null,
                        }}
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(['A', 'B', 'C', 'D'] as const)
                        .filter((opt) => Boolean(q.options[opt]?.trim()))
                        .map((opt) => {
                        const selected = quizAnswers[q.id] === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() =>
                              setQuizAnswers((prev) => ({ ...prev, [q.id]: opt }))
                            }
                            className={`text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm transition-colors ${
                              selected
                                ? 'bg-indigo-600 text-white border-indigo-600 font-semibold'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <span className="font-bold mr-1.5">{opt}.</span>
                            {q.options[opt]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={
                      Object.keys(quizAnswers).length <
                      task.comprehension_questions.length
                    }
                    onClick={handleSubmitClosedBookQuiz}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold"
                  >
                    Nộp bài kiểm tra ý chính
                  </button>
                </div>
              </div>
            )}

            {timedPhase === 'result' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50">
                    <div className="text-xs text-indigo-700 font-semibold">
                      Tốc độ đọc (WPM)
                    </div>
                    <div className="text-2xl font-extrabold text-indigo-950 mt-1 tabular-nums">
                      {currentTimedWpm.wpm} WPM
                    </div>
                    <div className="text-[11px] text-indigo-700">
                      {task.word_count} từ trong {readingSeconds?.toFixed(1)} giây
                    </div>
                  </div>
                  <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50">
                    <div className="text-xs text-emerald-700 font-semibold">
                      Độ hiểu ý chính
                    </div>
                    <div className="text-2xl font-extrabold text-emerald-950 mt-1 tabular-nums">
                      {comprehensionCorrect}/{task.comprehension_questions.length} ({currentCompPct}%)
                    </div>
                  </div>
                </div>

                <div className={`p-4 rounded-xl border ${fluency.badgeClass}`}>
                  <div className="text-sm font-extrabold">{fluency.title}</div>
                  <p className="text-xs mt-1">{fluency.feedback}</p>
                </div>

                {/* Review answers + toggle passage */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowReviewPassage((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>
                      {showReviewPassage
                        ? 'Ẩn đoạn văn đối chiếu'
                        : 'Mở xem lại đoạn văn đối chiếu'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => advanceToNextStage({ compCorrect: comprehensionCorrect })}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold"
                  >
                    <span>
                      {stageIdx + 1 < sequence.length
                        ? 'Sang chặng tiếp theo'
                        : 'Hoàn tất & Lưu điểm'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                {showReviewPassage && (
                  <div className="p-4 sm:p-5 rounded-xl border border-slate-200 bg-slate-50 text-sm leading-relaxed text-slate-800">
                    <LucianSentenceFocus
                      text={task.passage_text}
                      defaultEnabled={false}
                      compactHeader
                    />
                  </div>
                )}

                {task.comprehension_questions.map((q, qIdx) => {
                  const chosen = quizAnswers[q.id];
                  const ok = chosen === q.correct_option;
                  return (
                    <div
                      key={q.id}
                      className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                        ok
                          ? 'bg-emerald-50 border-emerald-200'
                          : 'bg-rose-50 border-rose-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-slate-900">
                          Câu {qIdx + 1}: {q.question}
                        </div>
                        <LucianQuestionFeedbackButton
                          compact
                          moduleType="speed_reading"
                          containerId={task.id}
                          containerTitle={task.title}
                          itemId={q.id}
                          itemLabel={`Câu hiểu bài ${qIdx + 1} (Đối chiếu)`}
                          studentId={studentId}
                          studentName={studentName}
                          contextSnapshot={{
                            stage: 'timed_wpm_result',
                            questionNumber: qIdx + 1,
                            question: q.question,
                            selectedOption: chosen ?? null,
                            correctOption: q.correct_option,
                            explanation: q.explanation,
                          }}
                        />
                      </div>
                      <div>
                        Em chọn: <b>{chosen ?? '—'}</b> · Đáp án đúng:{' '}
                        <b>{q.correct_option}</b>
                      </div>
                      {q.explanation && (
                        <div className="text-slate-700">{q.explanation}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : currentMode === 'skim_scan' ? (
          <div className="space-y-5">
            {task.scan_items.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-slate-500">
                  Bài này chưa có câu hỏi Skim &amp; Scan.
                </p>
                <button
                  type="button"
                  onClick={() => advanceToNextStage()}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold"
                >
                  Hoàn tất
                </button>
              </div>
            ) : scanPhase === 'preview_prompt' ? (
              <div className="max-w-xl mx-auto p-8 rounded-2xl border border-amber-200 bg-amber-50 text-center space-y-3">
                <Target className="w-8 h-8 text-amber-600 mx-auto" />
                <div className="text-xs font-bold uppercase tracking-wide text-amber-800">
                  Câu Scan {scanItemIdx + 1}/{task.scan_items.length} — Đọc kỹ từ khóa trước khi mở văn bản!
                </div>
                <div className="text-lg font-extrabold text-slate-900">
                  {task.scan_items[scanItemIdx].prompt}
                </div>
                <div className="text-3xl font-black text-amber-700 tabular-nums">
                  Mở đoạn văn sau {promptCountdown}s...
                </div>
              </div>
            ) : (
              (() => {
                const item = task.scan_items[scanItemIdx];
                const pct = Math.max(
                  0,
                  Math.min(100, (scanRemainingSec / item.time_limit_seconds) * 100)
                );
                return (
                  <div className="space-y-4">
                    <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50/70 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-amber-900">
                          Tìm câu chứa đáp án ({scanItemIdx + 1}/{task.scan_items.length}):
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <LucianQuestionFeedbackButton
                            compact
                            moduleType="speed_reading"
                            containerId={task.id}
                            containerTitle={task.title}
                            itemId={item.id}
                            itemLabel={`Skim & Scan ${scanItemIdx + 1}/${task.scan_items.length}`}
                            studentId={studentId}
                            studentName={studentName}
                            contextSnapshot={{
                              stage: 'skim_scan',
                              scanIndex: scanItemIdx + 1,
                              prompt: item.prompt,
                              targetSentenceIndex: item.target_sentence_index,
                            }}
                          />
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold tabular-nums ${
                              scanRemainingSec <= 5
                                ? 'bg-rose-600 text-white'
                                : 'bg-amber-200 text-amber-950'
                            }`}
                          >
                            <Timer className="w-3.5 h-3.5" />
                            {scanRemainingSec}s
                          </span>
                        </div>
                      </div>
                      <div className="text-sm sm:text-base font-extrabold text-slate-900">
                        {item.prompt}
                      </div>
                      <div className="w-full h-2 rounded-full bg-amber-200/70 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-1000 ${
                            scanRemainingSec <= 5 ? 'bg-rose-600' : 'bg-amber-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    {/* Clickable Sentences */}
                    <div className="p-5 rounded-2xl border border-slate-200 bg-white leading-loose text-sm sm:text-base space-y-1">
                      {sentences.map((s) => {
                        const isTarget =
                          hasClientScanKeys && s.index === item.target_sentence_index;
                        const isPicked = s.index === scanPickedIdx;
                        let styleClass =
                          'hover:bg-indigo-50 hover:text-indigo-950 cursor-pointer';
                        if (scanPhase === 'graded') {
                          if (!hasClientScanKeys) {
                            styleClass = isPicked
                              ? 'bg-indigo-100 text-indigo-950 border border-indigo-400 font-semibold'
                              : 'opacity-70';
                          } else if (isTarget) {
                            styleClass =
                              'bg-emerald-100 text-emerald-950 border border-emerald-400 font-semibold';
                          } else if (isPicked) {
                            styleClass =
                              'bg-rose-100 text-rose-950 border border-rose-400 line-through';
                          } else {
                            styleClass = 'opacity-60';
                          }
                        }
                        return (
                          <span
                            key={s.index}
                            onClick={() => handlePickScanSentence(s.index)}
                            className={`inline mr-1.5 px-1.5 py-0.5 rounded transition-colors ${styleClass}`}
                          >
                            <sup className="text-[10px] text-slate-400 mr-1 font-mono">
                              [{s.index + 1}]
                            </sup>
                            {s.text}
                          </span>
                        );
                      })}
                    </div>

                    {scanPhase === 'graded' && (
                      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-slate-50">
                        <div className="text-xs space-y-1">
                          {!hasClientScanKeys ? (
                            <div className="font-extrabold text-indigo-800">
                              {scanPickedIdx === null
                                ? 'Hết giờ! Đã ghi nhận câu này và sẽ chấm sau khi hoàn tất bài.'
                                : `Đã ghi nhận lựa chọn Câu [${scanPickedIdx + 1}] — Đáp án đúng sẽ hiển thị sau khi hoàn tất bài!`}
                            </div>
                          ) : (
                            <>
                              <div
                                className={`font-extrabold ${
                                  scanPickedIdx === item.target_sentence_index
                                    ? 'text-emerald-700'
                                    : 'text-rose-700'
                                }`}
                              >
                                {scanPickedIdx === item.target_sentence_index
                                  ? 'Chính xác! Em đã săn đúng câu chứa thông tin.'
                                  : scanPickedIdx === null
                                  ? 'Hết giờ! Đáp án đúng là câu được tô xanh.'
                                  : 'Chưa trúng! Hãy xem câu đáp án được tô xanh.'}
                              </div>
                              {item.explanation && (
                                <div className="text-slate-600">{item.explanation}</div>
                              )}
                            </>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={handleNextScanItem}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                        >
                          <span>
                            {scanItemIdx + 1 < task.scan_items.length
                              ? 'Câu Scan tiếp theo'
                              : stageIdx + 1 < sequence.length
                              ? 'Sang chặng tiếp theo'
                              : 'Hoàn tất & Lưu điểm'}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};
