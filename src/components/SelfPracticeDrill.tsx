import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useInstructionLanguage } from './shared/ExerciseInstruction';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Eye,
  EyeOff,
  Headphones,
  Lock,
  MapPin,
  RotateCcw,
  ShieldAlert,
  Shuffle,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import { dataService } from '../services/dataService';
import {
  AnswerOption,
  ErrorBankRecord,
  ShuffledQuestionOptionMap,
  VocabCardRecord,
} from '../types';
import {
  formatErrorMasteryProgress,
  getErrorMasteryThreshold,
  MASTERY_THRESHOLD_EVENT,
  type ErrorMasteryThreshold,
} from '../utils/errorMasteryConfig';
import {
  buildReasonVerificationChoices,
  getSpacingLockState,
  type ReasonVerificationOption,
} from '../utils/transferMasteryEngine';
import { findEvidenceRangeInText } from '../utils/evidenceHighlight';
import { analyzeListeningError } from '../utils/listeningErrorAnalyzer';
import {
  getListeningOptionLabelText,
  resolveListeningMaskDisplay,
} from '../utils/listeningMaskPolicy';
import { resolveListeningScript } from '../utils/listeningScriptParser';
import {
  gradeShuffledSelection,
  shuffleQuestionOptions,
} from '../utils/optionShuffler';
import { AnnotatedScriptViewer } from './AnnotatedScriptViewer';
import {
  extractQuestionNumber,
  groupQuestionsForDisplay,
  splitReadingPassages,
} from '../utils/questionGrouping';
import { InlineDiagnosticAudioPlayer } from './ui/InlineDiagnosticAudioPlayer';
import { FcQuestionFeedbackButton } from './ui/patterns';
import { resolveAudioUrl } from '../services/audioUrlService';
import { getSavedStudentSessionSync } from '../utils/studentSessionStorage';
import { isRealHttpAudioUrl } from '../utils/questionAudioResolver';
import { HighlightVocabContainer } from './vocab/HighlightVocabContainer';
import { QuickAddVocabDraft } from './vocab/QuickAddVocabModal';
import { StudentAddSharedVocabModal } from './vocab/StudentAddSharedVocabModal';

interface SelfPracticeDrillProps {
  title: string;
  subtitle?: string;
  items: ErrorBankRecord[];
  pin: string;
  studentId?: string;
  studentName?: string;
  remainingErrorCount?: number;
  onPracticeNextBatch?: () => void;
  onBackToRecommendations: () => void;
  onAttemptRecorded?: (
    errorBankId: string,
    isCorrect: boolean,
    updated?: {
      status: ErrorBankRecord['status'];
      consecutive_correct_count: number;
    }
  ) => void;
  onVocabProposed?: (card: VocabCardRecord) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const SelfPracticeDrill: React.FC<SelfPracticeDrillProps> = ({
  title,
  subtitle,
  items,
  pin,
  studentId,
  studentName,
  remainingErrorCount = 0,
  onPracticeNextBatch,
  onBackToRecommendations,
  onAttemptRecorded,
  onVocabProposed,
  onNotify,
}) => {
  const { lang, vi, toggle } = useInstructionLanguage();
  const [practiceItems, setPracticeItems] = useState<ErrorBankRecord[]>(items);
  const [unitIdx, setUnitIdx] = useState(0);
  const [selectedMap, setSelectedMap] = useState<Record<string, AnswerOption>>({});
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>({});
  const [explainOpenMap, setExplainOpenMap] = useState<Record<string, boolean>>({});
  const [activeEvidenceQId, setActiveEvidenceQId] = useState<string | null>(null);
  const [scrollPulse, setScrollPulse] = useState(0);
  const [mobilePassageCollapsed, setMobilePassageCollapsed] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  // Mỗi lượt mở / luyện lại sinh seed mới để tự động đảo A, B, C, D chống học vẹt vị trí
  const [attemptNonce, setAttemptNonce] = useState<number>(() => Date.now());
  const [listeningRevealMap, setListeningRevealMap] = useState<Record<string, boolean>>({});
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());
  const [pendingReasonMap, setPendingReasonMap] = useState<
    Record<string, { selectedOriginalKey?: string }>
  >({});
  const [reasonHintMap, setReasonHintMap] = useState<Record<string, string>>({});
  const [masteryThreshold, setMasteryThreshold] = useState<ErrorMasteryThreshold>(() =>
    getErrorMasteryThreshold()
  );

  useEffect(() => {
    const sync = () => setMasteryThreshold(getErrorMasteryThreshold());
    window.addEventListener(MASTERY_THRESHOLD_EVENT, sync);
    window.addEventListener('storage', sync);
    void dataService
      .fetchStudentPedagogySettings(pin, studentId)
      .then((res) => setMasteryThreshold(res.mastery_streak_threshold))
      .catch(() => undefined);
    return () => {
      window.removeEventListener(MASTERY_THRESHOLD_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [pin, studentId]);

  useEffect(() => {
    const interval = window.setInterval(() => setNowTickMs(Date.now()), 30000);
    return () => window.clearInterval(interval);
  }, []);

  const [reviewFont, setReviewFont] = useState<'sm' | 'md' | 'lg'>(() => {
    try {
      const v = localStorage.getItem('toeic_review_font');
      return v === 'sm' || v === 'lg' ? v : 'md';
    } catch {
      return 'md';
    }
  });
  useEffect(() => {
    setPracticeItems(items);
    setUnitIdx(0);
    setSelectedMap({});
    setCheckedMap({});
    setExplainOpenMap({});
    setActiveEvidenceQId(null);
    setShowSummary(false);
    setAttemptNonce(Date.now());
    setListeningRevealMap({});
    setPendingReasonMap({});
    setReasonHintMap({});
  }, [items]);

  const reviewFontPx =
    reviewFont === 'sm' ? '16px' : reviewFont === 'lg' ? '20px' : '18px';
  const changeReviewFont = (k: 'sm' | 'md' | 'lg') => {
    setReviewFont(k);
    try {
      localStorage.setItem('toeic_review_font', k);
    } catch {
      // ignore
    }
  };

  // Highlight-to-Propose Vocab (Student only — hidden student picker)
  const [proposeDraft, setProposeDraft] = useState<QuickAddVocabDraft | null>(null);
  const activeMarkRef = useRef<HTMLElement | null>(null);

  const units = useMemo(
    () => groupQuestionsForDisplay(practiceItems),
    [practiceItems]
  );

  const currentUnit = units[unitIdx] ?? units[0];

  useEffect(() => {
    if (!activeEvidenceQId) return;
    const t = window.setTimeout(() => {
      activeMarkRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
    return () => window.clearTimeout(t);
  }, [activeEvidenceQId, scrollPulse, mobilePassageCollapsed]);

  const shuffleMapsByItemId = useMemo<Record<string, ShuffledQuestionOptionMap>>(() => {
    const out: Record<string, ShuffledQuestionOptionMap> = {};
    practiceItems.forEach((it, idx) => {
      out[it.id] = shuffleQuestionOptions({
        questionId: it.question_id ?? it.id,
        part: it.part,
        questionText: it.question_text,
        options: (it.options ?? {}) as Record<string, string>,
        correctOption: it.correct_option,
        previousWrongOption: it.last_selected_option ?? it.selected_option,
        enableShuffle: true,
        seed: `self::${attemptNonce}::${it.id}::${idx}`,
      });
    });
    return out;
  }, [practiceItems, attemptNonce]);

  const checkedCount = useMemo(
    () => practiceItems.filter((it) => checkedMap[it.id]).length,
    [practiceItems, checkedMap]
  );

  const correctCount = useMemo(
    () =>
      practiceItems.filter((it) => {
        if (!checkedMap[it.id]) return false;
        const map = shuffleMapsByItemId[it.id];
        if (!map) return selectedMap[it.id] === it.correct_option;
        return gradeShuffledSelection(
          selectedMap[it.id],
          map.displayToOriginal,
          it.correct_option
        ).isCorrect;
      }).length,
    [practiceItems, checkedMap, selectedMap, shuffleMapsByItemId]
  );

  const stillWrongItems = useMemo(
    () =>
      practiceItems.filter((it) => {
        if (!checkedMap[it.id]) return true;
        const map = shuffleMapsByItemId[it.id];
        if (!map) return selectedMap[it.id] !== it.correct_option;
        return !gradeShuffledSelection(
          selectedMap[it.id],
          map.displayToOriginal,
          it.correct_option
        ).isCorrect;
      }),
    [practiceItems, checkedMap, selectedMap, shuffleMapsByItemId]
  );

  const handleCheckItem = async (item: ErrorBankRecord) => {
    const lockState = getSpacingLockState(item, nowTickMs);
    if (lockState.locked) {
      onNotify?.(
        `Câu yếu đang trong thời gian giãn cách ≥ 24 giờ (${lockState.countdownLabel}). Em vẫn có thể mở Xem giải thích / Script bên dưới.`,
        'info'
      );
      return;
    }

    const pickedDisplay = selectedMap[item.id];
    if (!pickedDisplay || checkedMap[item.id] || pendingReasonMap[item.id]) return;

    const map = shuffleMapsByItemId[item.id];
    const graded = map
      ? gradeShuffledSelection(pickedDisplay, map.displayToOriginal, item.correct_option)
      : { selectedOriginalKey: pickedDisplay, isCorrect: pickedDisplay === item.correct_option };
    const isCorrect = graded.isCorrect;

    // Nếu chọn đúng đáp án A/B/C/D: yêu cầu bước xác nhận quy tắc/bẫy/bằng chứng 5 giây trước khi chốt Resolved
    if (isCorrect) {
      setPendingReasonMap((prev) => ({
        ...prev,
        [item.id]: { selectedOriginalKey: graded.selectedOriginalKey ?? undefined },
      }));
      setReasonHintMap((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      return;
    }

    // Nếu chọn sai: chốt ngay kết quả sai & giữ nguyên/mở lại Reviewing + khóa 24h
    setCheckedMap((prev) => ({ ...prev, [item.id]: true }));
    setExplainOpenMap((prev) => ({ ...prev, [item.id]: false }));

    const optimisticStatus: ErrorBankRecord['status'] =
      item.status === 'mastered' ? 'relapsed' : 'reviewing';

    setPracticeItems((prev) =>
      prev.map((it) =>
        it.id === item.id
          ? {
              ...it,
              consecutive_correct_count: 0,
              status: optimisticStatus,
            }
          : it
      )
    );

    const session = getSavedStudentSessionSync();
    const effectivePin = pin.trim() || session?.pin?.trim() || '';
    const hasStudentAuth = Boolean(effectivePin || session?.sessionToken?.trim());
    if (hasStudentAuth) {
      try {
        const res = await dataService.recordErrorReviewAttempt(
          effectivePin,
          item.id,
          false,
          false,
          {
            selectedOption: graded.selectedOriginalKey ?? pickedDisplay,
          }
        );
        setPracticeItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  consecutive_correct_count: res.consecutive_correct_count ?? 0,
                  status: res.status ?? optimisticStatus,
                  unlock_review_at: res.unlock_review_at ?? it.unlock_review_at,
                }
              : it
          )
        );
        onAttemptRecorded?.(item.id, false, {
          status: res.status ?? optimisticStatus,
          consecutive_correct_count: res.consecutive_correct_count ?? 0,
        });
      } catch {
        onAttemptRecorded?.(item.id, false, {
          status: optimisticStatus,
          consecutive_correct_count: 0,
        });
      }
    } else {
      onAttemptRecorded?.(item.id, false, {
        status: optimisticStatus,
        consecutive_correct_count: 0,
      });
    }
  };

  const handleConfirmReasonChoice = async (
    item: ErrorBankRecord,
    opt: ReasonVerificationOption
  ) => {
    if (!opt.isCorrect) {
      setReasonHintMap((prev) => ({
        ...prev,
        [item.id]: 'Chưa đúng quy tắc/bẫy trọng tâm của câu này — hãy đọc kỹ lại nhé!',
      }));
      return;
    }

    const selectedOriginalKey =
      pendingReasonMap[item.id]?.selectedOriginalKey ??
      (shuffleMapsByItemId[item.id]?.displayToOriginal[selectedMap[item.id]] ??
        selectedMap[item.id] ??
        null);

    setPendingReasonMap((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    setReasonHintMap((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    setCheckedMap((prev) => ({ ...prev, [item.id]: true }));
    setExplainOpenMap((prev) => ({ ...prev, [item.id]: false }));

    const nextConsec = (item.consecutive_correct_count ?? 0) + 1;
    // Tầng 1: Sửa đúng câu cũ + xác nhận quy tắc -> Đã xử lý (resolved), KHÔNG tự phong mastered
    const optimisticStatus: ErrorBankRecord['status'] =
      item.status === 'mastered' ? 'mastered' : 'resolved';

    setPracticeItems((prev) =>
      prev.map((it) =>
        it.id === item.id
          ? {
              ...it,
              consecutive_correct_count: nextConsec,
              status: optimisticStatus,
              last_review_verified_reason: true,
            }
          : it
      )
    );

    const session = getSavedStudentSessionSync();
    const effectivePin = pin.trim() || session?.pin?.trim() || '';
    const hasStudentAuth = Boolean(effectivePin || session?.sessionToken?.trim());
    if (hasStudentAuth) {
      try {
        const res = await dataService.recordErrorReviewAttempt(
          effectivePin,
          item.id,
          true,
          true,
          {
            selectedOption: selectedOriginalKey,
          }
        );
        const finalStatus = res.status ?? optimisticStatus;
        const finalConsec = res.consecutive_correct_count ?? nextConsec;
        setPracticeItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  consecutive_correct_count: finalConsec,
                  status: finalStatus,
                  resolved_at: res.resolved_at ?? it.resolved_at,
                  last_review_verified_reason: true,
                }
              : it
          )
        );
        onNotify?.(
          '✓ Đã xử lý câu cũ (Resolved · Tối đa 5%). Hãy làm thêm câu MỚI cùng kỹ năng để đạt Mastered (15%)!',
          'success'
        );
        onAttemptRecorded?.(item.id, true, {
          status: finalStatus,
          consecutive_correct_count: finalConsec,
        });
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Không thể lưu lượt ôn tập.',
          'error'
        );
      }
    } else {
      onAttemptRecorded?.(item.id, true, {
        status: optimisticStatus,
        consecutive_correct_count: nextConsec,
      });
    }
  };

  const handleRestartSubset = (nextList: ErrorBankRecord[]) => {
    if (nextList.length === 0) return;
    setPracticeItems(nextList);
    setUnitIdx(0);
    setSelectedMap({});
    setCheckedMap({});
    setExplainOpenMap({});
    setActiveEvidenceQId(null);
    setShowSummary(false);
    setAttemptNonce((n) => n + 1);
    setListeningRevealMap({});
  };

  // Summary Screen
  if (showSummary) {
    const pct =
      practiceItems.length > 0
        ? Math.round((correctCount / practiceItems.length) * 100)
        : 0;

    return (
      <div className="max-w-2xl mx-auto bg-white border border-fc-divider rounded-2xl p-6 sm:p-8 text-center space-y-5 shadow-xs">
        <div className="w-14 h-14 rounded-2xl bg-fc-success-bg text-fc-success-ink flex items-center justify-center mx-auto">
          <Trophy className="w-7 h-7" />
        </div>
        <div>
          <h2 className="text-xl font-extrabold text-fc-text">
            Hoàn thành phiên Tự luyện câu yếu!
          </h2>
          <p className="text-sm text-fc-muted mt-1">
            {title} — Kết quả tự luyện đã được ghi nhận riêng, không ảnh hưởng điểm bài kiểm tra chính thức.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 max-w-sm mx-auto">
          <div className="p-4 rounded-xl bg-fc-success-bg border border-fc-success/30">
            <div className="text-xs font-semibold text-fc-success-ink">
              Vừa chinh phục đúng
            </div>
            <div className="text-2xl font-extrabold text-fc-success-ink tabular-nums mt-0.5">
              {correctCount}/{practiceItems.length} câu
            </div>
          </div>
          <div className="p-4 rounded-xl bg-fc-selected border border-fc-selected-border">
            <div className="text-xs font-semibold text-fc-hover">Độ chính xác</div>
            <div className="text-2xl font-extrabold text-fc-pressed tabular-nums mt-0.5">
              {pct}%
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {stillWrongItems.length > 0 ? (
            <button
              type="button"
              onClick={() => handleRestartSubset(stillWrongItems)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-fc-pending hover:brightness-90 text-fc-on-primary text-sm font-extrabold"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Luyện lại {stillWrongItems.length} câu vẫn còn sai</span>
            </button>
          ) : null}

          {remainingErrorCount > 0 && onPracticeNextBatch ? (
            <button
              type="button"
              onClick={onPracticeNextBatch}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-fc-primary hover:bg-fc-hover text-white text-sm font-extrabold shadow-xs"
            >
              <Sparkles className="w-4 h-4" />
              <span>⚡ Làm thêm {Math.min(5, remainingErrorCount)} câu nữa</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={onBackToRecommendations}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-fc-primary hover:bg-fc-hover text-white text-sm font-bold"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại Gợi ý</span>
          </button>
        </div>
      </div>
    );
  }

  if (!currentUnit) {
    return (
      <div className="bg-white border border-fc-divider rounded-2xl p-8 text-center space-y-3">
        <p className="text-sm text-fc-muted">Không có câu yếu nào để luyện tập.</p>
        <button
          type="button"
          onClick={onBackToRecommendations}
          className="px-4 py-2 text-xs font-bold text-white bg-fc-primary rounded-lg"
        >
          Quay lại Gợi ý
        </button>
      </div>
    );
  }

  const isSplitReading =
    (currentUnit.part === 6 || currentUnit.part === 7) &&
    Boolean(currentUnit.sharedPassageText?.trim());
  const passages = isSplitReading
    ? splitReadingPassages(currentUnit.sharedPassageText)
    : [];

  const activeEvidenceItem = activeEvidenceQId
    ? currentUnit.questions.find((q) => q.id === activeEvidenceQId) ?? null
    : null;
  const firstMatchedPassageIdx =
    activeEvidenceItem?.evidence_sentence
      ? passages.findIndex((p) =>
          Boolean(findEvidenceRangeInText(p, activeEvidenceItem.evidence_sentence))
        )
      : -1;

  const renderPassageWithHighlight = (text: string, isFirstMatch: boolean) => {
    const range = activeEvidenceItem?.evidence_sentence
      ? findEvidenceRangeInText(text, activeEvidenceItem.evidence_sentence)
      : null;
    if (!range) return text;
    return (
      <>
        {text.slice(0, range.start)}
        <mark
          ref={isFirstMatch ? activeMarkRef : undefined}
          className="bg-fc-pending-bg/90 text-fc-text rounded px-0.5 ring-2 ring-fc-pending/70"
        >
          {text.slice(range.start, range.end)}
        </mark>
        {text.slice(range.end)}
      </>
    );
  };

  const renderQuestionBlock = (item: ErrorBankRecord, idxInUnit: number) => {
    const qNum = extractQuestionNumber(item, (currentUnit.indices[idxInUnit] ?? idxInUnit) + 1);
    const pickedDisplay = selectedMap[item.id];
    const isChecked = Boolean(checkedMap[item.id]);
    const shuffleMap = shuffleMapsByItemId[item.id];
    const corKey = String(item.correct_option ?? '').trim().toUpperCase() as AnswerOption;
    const correctDisplayLetter = shuffleMap?.originalToDisplay[corKey] ?? corKey;
    const gradedResult =
      isChecked && pickedDisplay
        ? shuffleMap
          ? gradeShuffledSelection(pickedDisplay, shuffleMap.displayToOriginal, item.correct_option)
          : { selectedOriginalKey: pickedDisplay, isCorrect: pickedDisplay === item.correct_option }
        : { selectedOriginalKey: null, isCorrect: false };
    const isCorrect = isChecked && gradedResult.isCorrect;
    const isExplainOpen = Boolean(explainOpenMap[item.id]);
    const maskState = resolveListeningMaskDisplay({
      part: item.part,
      maskMode: 'exam_standard',
      allowStudentToggle: true,
      studentShowTextOverride: isChecked ? true : (listeningRevealMap[item.id] ?? null),
    });

    const resolvedScript =
      item.part <= 4
        ? resolveListeningScript(item, items)
        : { script: '', source: 'none' as const };
    const transcriptText = resolvedScript.script;
    const liveListeningDiag =
      item.part <= 4 && isChecked && !isCorrect
        ? analyzeListeningError({
            part: item.part,
            group_id: item.group_id,
            audio_script: item.audio_script,
            passage_text: item.passage_text,
            audio_url: item.audio_url,
            question_text: item.question_text,
            options: item.options,
            correct_option: item.correct_option,
            selected_option: gradedResult.selectedOriginalKey ?? pickedDisplay ?? null,
            explanation: item.explanation,
            evidence_sentence: item.evidence_sentence,
            groupQuestions: items,
          })
        : null;
    const hasExplain = Boolean(
      transcriptText || item.explanation?.trim() || item.evidence_sentence?.trim() || liveListeningDiag
    );
    const hasPassageEvidence = Boolean(
      isSplitReading &&
        item.evidence_sentence?.trim() &&
        passages.some((p) => Boolean(findEvidenceRangeInText(p, item.evidence_sentence)))
    );

    return (
      <div
        key={item.id}
        data-vocab-source={item.source_label}
        className={`exercise-question space-y-3.5 ${
          !isChecked
            ? 'bg-white border-fc-divider'
            : isCorrect
              ? 'bg-fc-success-bg/40 border-fc-success/30'
              : 'bg-fc-error-bg/40 border-fc-error/30'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-fc-primary text-white text-xs font-extrabold">
              Part {item.part} · Câu {qNum}
            </span>
            <span className="text-xs text-fc-muted">({item.source_label})</span>
            {shuffleMap?.wasShuffled ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fc-selected text-fc-hover border border-fc-selected-border text-[10.5px] font-bold">
                <Shuffle className="w-2.5 h-2.5" /> Đã đảo A–D
              </span>
            ) : shuffleMap?.lockReason ? (
              <span
                title={shuffleMap.lockReason}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fc-workspace text-fc-muted border border-fc-divider text-[10.5px] font-bold"
              >
                <Lock className="w-2.5 h-2.5" /> Giữ thứ tự gốc
              </span>
            ) : null}
            {(() => {
              const lockState = getSpacingLockState(item, nowTickMs);
              if (item.status === 'mastered') {
                return (
                  <span className="px-2.5 py-0.5 rounded-full bg-fc-success-bg text-fc-success-ink border border-fc-success/30 text-[11px] font-bold">
                    ✓ Đã làm chủ chuyển giao (Mastered · câu MỚI)
                  </span>
                );
              }
              if (item.status === 'resolved') {
                return (
                  <span
                    title="Đã sửa đúng câu cũ + xác nhận quy tắc (Tầng 1 · tối đa 5%). Cần làm đúng câu MỚI để đạt Mastered (15%)."
                    className="px-2.5 py-0.5 rounded-full bg-fc-selected text-fc-pressed border border-fc-selected-border text-[11px] font-bold"
                  >
                    ✓ Đã xử lý câu cũ (Resolved) · Cần câu MỚI lên Mastered
                  </span>
                );
              }
              if (item.status === 'relapsed') {
                return (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-fc-error-bg text-fc-error border border-fc-error/30 text-[11px] font-bold">
                    <ShieldAlert className="w-3 h-3" /> Tái phát · Cần vá lại
                  </span>
                );
              }
              if (lockState.locked) {
                return (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-fc-workspace text-fc-text border border-fc-control text-[11px] font-bold tabular-nums">
                    <Clock className="w-3 h-3 text-fc-pending" /> Mở lại sau {lockState.countdownLabel}
                  </span>
                );
              }
              const prog = formatErrorMasteryProgress(
                item.consecutive_correct_count,
                masteryThreshold
              );
              return (
                <span className="px-2.5 py-0.5 rounded-full bg-fc-pending-bg text-fc-pending border border-fc-pending/30 text-[11px] font-bold tabular-nums">
                  {prog.label}
                </span>
              );
            })()}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {maskState.isListening && maskState.canStudentToggle && !isChecked ? (
              <button
                type="button"
                onClick={() =>
                  setListeningRevealMap((prev) => ({
                    ...prev,
                    [item.id]: maskState.maskStem,
                  }))
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-fc-selected-border bg-fc-selected text-fc-pressed text-[11px] font-bold hover:bg-fc-selected"
              >
                {maskState.maskStem ? (
                  <>
                    <Eye className="w-3 h-3" />
                    <span>👁 Hiện chữ câu hỏi</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3 h-3" />
                    <span>🙈 Che chữ (Luyện tai)</span>
                  </>
                )}
              </button>
            ) : null}
            {isChecked ? (
              isCorrect ? (
                <span className="inline-flex items-center gap-1 text-xs font-extrabold text-fc-success-ink">
                  <CheckCircle2 className="w-4 h-4" /> Chính xác!
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-extrabold text-fc-error">
                  <XCircle className="w-4 h-4" /> Chưa đúng (Đáp án: {correctDisplayLetter})
                </span>
              )
            ) : (
              <span className="text-xs text-fc-muted" lang={lang}>
                {vi ? 'Chọn đáp án rồi bấm Kiểm tra' : 'Choose an answer, then check it.'}
                {toggle}
              </span>
            )}
            <FcQuestionFeedbackButton
              moduleType="weakness_drill"
              containerId={item.question_id ?? item.id}
              containerTitle={title}
              itemId={item.id}
              itemLabel={`Part ${item.part} · Câu ${qNum} (${item.source_label})`}
              studentId={studentId ?? item.student_id}
              studentName={studentName}
              compact
              contextSnapshot={{
                question_text: item.question_text,
                options: item.options as Record<string, string>,
                student_answer: gradedResult.selectedOriginalKey ?? pickedDisplay ?? null,
                system_correct_answer: isChecked ? item.correct_option : null,
                explanation: isChecked ? item.explanation : null,
              }}
            />
          </div>
        </div>

        {/* Audio thật cho Part 1–2 riêng lẻ (cấm giọng AI tts://) */}
        {item.part <= 2 ? (() => {
          const resolved = resolveAudioUrl(item.audio_url);
          return isRealHttpAudioUrl(resolved) && resolved ? (
            <InlineDiagnosticAudioPlayer src={resolved} compact />
          ) : (
            <div className="rounded-lg bg-fc-workspace border border-fc-divider px-3 py-2 text-xs text-fc-muted">
              Câu Listening này chưa gắn file MP3 gốc — hãy đối chiếu Audio Script sau khi kiểm tra đáp án.
            </div>
          );
        })() : null}

        {maskState.maskStem && !isChecked ? (
          <div className="rounded-xl border border-fc-selected-border bg-fc-selected/70 px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-fc-pressed">
            <Headphones className="w-4 h-4 text-fc-primary shrink-0" />
            <span lang={lang}>
              {vi ? 'Đang che chữ câu hỏi để luyện tai. Nghe và chọn đáp án bên dưới.'
                : 'The question is hidden. Listen and choose an answer below.'}
            </span>
          </div>
        ) : (
          <p className="text-[1.02em] leading-relaxed font-medium text-fc-text">
            {item.question_text}
          </p>
        )}

        <div className="space-y-2">
          {(shuffleMap?.entries ?? []).map((entry) => {
            const key = entry.displayLetter;
            const isSel = pickedDisplay === key;
            const isCorr = entry.originalKey === corKey;
            const optionText =
              maskState.isListening && !isChecked
                ? getListeningOptionLabelText(
                    item.part,
                    key,
                    entry.cleanText,
                    maskState.maskOptionText
                  )
                : entry.cleanText || `Phương án ${key}`;

            let cls =
              'bg-white border border-fc-divider text-fc-text hover:border-fc-primary hover:bg-fc-selected/40';
            let badge: string | null = null;
            let icon: React.ReactNode = null;

            if (!isChecked) {
              if (isSel) {
                cls = 'bg-fc-selected border-2 border-fc-primary font-semibold text-fc-pressed';
              }
            } else {
              if (isSel && isCorr) {
                cls =
                  'bg-fc-success-bg border-2 border-fc-success font-semibold text-fc-success-ink';
                badge = 'Bạn chọn · Đáp án đúng';
                icon = <CheckCircle2 className="w-5 h-5 text-fc-success shrink-0" />;
              } else if (isSel) {
                cls = 'bg-fc-error-bg border-2 border-fc-error font-medium text-fc-error';
                badge = 'Bạn đã chọn (Sai)';
                icon = <XCircle className="w-5 h-5 text-fc-error shrink-0" />;
              } else if (isCorr) {
                cls =
                  'bg-fc-success-bg border-2 border-fc-success font-semibold text-fc-success-ink';
                badge = 'Đáp án đúng';
                icon = <CheckCircle2 className="w-5 h-5 text-fc-success shrink-0" />;
              }
            }

            const isItemLocked = getSpacingLockState(item, nowTickMs).locked && !isChecked;
            const isAwaitingReason = Boolean(pendingReasonMap[item.id]);

            return (
              <button
                key={key}
                type="button"
                disabled={isChecked || isAwaitingReason || isItemLocked}
                onClick={() =>
                  setSelectedMap((prev) => ({ ...prev, [item.id]: key }))
                }
                aria-pressed={isSel}
                data-outcome={isChecked ? isCorr ? 'correct' : isSel ? 'wrong' : 'neutral' : undefined}
                className={`exercise-choice w-full flex-wrap justify-between ${
                  isItemLocked ? 'opacity-65 cursor-not-allowed bg-fc-workspace border border-fc-divider text-fc-muted' : cls
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {icon}
                  <span>
                    <b className="mr-1.5">({key})</b>
                    {optionText}
                  </span>
                </div>
                {badge ? (
                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-white/80 border border-current text-[11px] font-bold">
                    {badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {(() => {
          const lockState = getSpacingLockState(item, nowTickMs);
          const pendingReason = pendingReasonMap[item.id];
          if (lockState.locked && !isChecked) {
            return (
              <div className="rounded-xl border border-fc-pending/30 bg-fc-pending-bg/80 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-fc-pending">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-fc-pending shrink-0" />
                  <span>
                    <b>Khóa giãn cách ≥ 24 giờ ({lockState.countdownLabel}):</b> Tránh nhớ vẹt vị trí cũ ngay sau khi sai. Em vẫn có thể mở <b>Xem giải thích / Audio Script</b> để ôn lại lý thuyết.
                  </span>
                </div>
                {hasExplain ? (
                  <button
                    type="button"
                    onClick={() =>
                      setExplainOpenMap((prev) => ({ ...prev, [item.id]: !isExplainOpen }))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-fc-pending/30 text-fc-pending font-bold hover:bg-fc-pending-bg"
                  >
                    {isExplainOpen ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{isExplainOpen ? 'Ẩn giải thích' : 'Xem giải thích'}</span>
                  </button>
                ) : null}
              </div>
            );
          }

          if (pendingReason && !isChecked) {
            const prompt = buildReasonVerificationChoices(item);
            return (
              <div className="rounded-xl border-2 border-fc-selected-border bg-fc-selected/70 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-fc-pressed">
                  <CheckSquare className="w-4 h-4 text-fc-primary shrink-0" />
                  <span>Đúng đáp án! {prompt.promptTitle}</span>
                </div>
                <p className="text-[11px] text-fc-pressed">{prompt.helperText}</p>
                <div className="space-y-1.5">
                  {prompt.options.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => void handleConfirmReasonChoice(item, opt)}
                      className="w-full text-left px-3 py-2 rounded-lg bg-white hover:bg-fc-selected/70 border border-fc-selected-border text-xs font-semibold text-fc-text transition-colors"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {reasonHintMap[item.id] ? (
                  <p className="text-xs font-bold text-fc-error">{reasonHintMap[item.id]}</p>
                ) : null}
              </div>
            );
          }

          return !isChecked ? (
          <div className="flex justify-end pt-1">
            <button
              type="button"
              disabled={!pickedDisplay}
              onClick={() => void handleCheckItem(item)}
              className="px-4 py-2 rounded-xl bg-fc-primary hover:bg-fc-hover disabled:opacity-40 text-white text-xs sm:text-sm font-bold"
            >
              Kiểm tra đáp án
            </button>
          </div>
          ) : null;
        })()}

        {isChecked && hasExplain ? (
          <div className="pt-1 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !isExplainOpen;
                  setExplainOpenMap((prev) => ({ ...prev, [item.id]: next }));
                  if (next && hasPassageEvidence) {
                    setMobilePassageCollapsed(false);
                    setActiveEvidenceQId(item.id);
                    setScrollPulse((n) => n + 1);
                  } else if (!next && activeEvidenceQId === item.id) {
                    setActiveEvidenceQId(null);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition-colors ${
                  isExplainOpen
                    ? 'bg-fc-workspace text-fc-text border-fc-control hover:bg-fc-divider'
                    : 'bg-white text-fc-hover border-fc-selected-border hover:bg-fc-selected'
                }`}
              >
                {isExplainOpen ? (
                  <>
                    <EyeOff className="w-4 h-4" />
                    <span>Ẩn giải thích</span>
                    <ChevronUp className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    <Eye className="w-4 h-4" />
                    <span>Xem giải thích</span>
                    <ChevronDown className="w-4 h-4" />
                  </>
                )}
              </button>

              {hasPassageEvidence ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobilePassageCollapsed(false);
                    setActiveEvidenceQId(item.id);
                    setScrollPulse((n) => n + 1);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border bg-fc-pending-bg text-fc-pending border-fc-pending/30 hover:bg-fc-pending-bg"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Tìm bằng chứng trong bài</span>
                </button>
              ) : null}
            </div>

            {isExplainOpen ? (
              <div className="space-y-2">
                {item.part <= 4 && (transcriptText || liveListeningDiag || item.diagnostic_evidence) ? (
                  <AnnotatedScriptViewer
                    part={item.part}
                    script={transcriptText}
                    primaryTag={liveListeningDiag?.primary_tag ?? item.primary_tag}
                    autoTagReason={liveListeningDiag?.auto_tag_reason ?? item.auto_tag_reason}
                    evidence={liveListeningDiag?.diagnostic_evidence ?? item.diagnostic_evidence}
                    showCallout={!isCorrect}
                  />
                ) : null}

                {item.explanation ? (
                  <p className="text-[0.9em] leading-relaxed text-fc-text bg-white p-3.5 rounded-lg border border-fc-divider">
                    <b>Giải thích:</b> {item.explanation}
                  </p>
                ) : null}

                {item.evidence_sentence ? (
                  <p className="text-[0.9em] leading-relaxed text-fc-text italic bg-fc-pending-bg/80 px-3.5 py-2.5 rounded-lg border border-fc-pending/30">
                    <b>Bằng chứng:</b> &ldquo;{item.evidence_sentence}&rdquo;
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="exercise-sheet space-y-4">
      {/* Top Toolbar */}
      <div className="exercise-mast flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToRecommendations}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-fc-workspace hover:bg-fc-divider text-xs font-bold text-fc-text"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Quay lại Gợi ý</span>
          </button>
          <div>
            <div className="text-sm sm:text-base font-extrabold text-fc-text flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-fc-primary" />
              <span>Tự luyện: {title}</span>
            </div>
            <div className="text-xs text-fc-muted">
              {subtitle || 'Tự luyện tập không ảnh hưởng điểm chính thức • Tô đen từ bất kỳ để đề xuất thêm từ'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="px-2.5 py-1 rounded-full bg-fc-selected border border-fc-selected-border text-xs font-bold text-fc-pressed tabular-nums">
            Đã làm {checkedCount}/{practiceItems.length} câu
          </span>

          <div className="inline-flex items-center gap-1 bg-fc-workspace p-0.5 rounded-lg border border-fc-divider">
            {([['sm', 'A-'], ['md', 'Mặc định'], ['lg', 'A+']] as const).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => changeReviewFont(k)}
                className={`px-2.5 py-1 rounded-md text-xs font-bold ${
                  reviewFont === k ? 'bg-white text-fc-hover shadow-xs' : 'text-fc-muted'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content wrapped in HighlightVocabContainer */}
      <HighlightVocabContainer
        enabled
        buttonLabel="+ Lưu từ vào Kho chung"
        onRequestQuickAdd={(draft) => setProposeDraft(draft)}
        className="space-y-4"
      >
        {isSplitReading ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Sticky Passage */}
            <div className="lg:col-span-6 lg:sticky lg:top-20">
              <div className="bg-white border border-fc-divider rounded-2xl overflow-hidden shadow-2xs">
                <div className="px-4 py-2.5 bg-fc-workspace border-b border-fc-divider flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-fc-hover">
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Đoạn văn Part {currentUnit.part}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobilePassageCollapsed((v) => !v)}
                    className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-fc-divider text-xs font-semibold text-fc-text"
                  >
                    {mobilePassageCollapsed ? 'Mở rộng đoạn văn' : 'Thu gọn đoạn văn'}
                  </button>
                </div>

                {!mobilePassageCollapsed ? (
                  <div
                    style={{ fontSize: reviewFontPx }}
                    className="p-4 sm:p-5 max-h-[42vh] lg:max-h-[calc(100vh-7rem)] overflow-y-auto clean-scroll space-y-4"
                  >
                    {passages.length > 1 ? (
                      passages.map((pText, pIdx) => (
                        <div
                          key={pIdx}
                          className="p-3.5 rounded-xl bg-fc-workspace/70 border border-fc-divider space-y-1.5"
                        >
                          <div className="text-xs font-extrabold uppercase text-fc-hover">
                            Đoạn văn {pIdx + 1}
                          </div>
                          <div className="text-[1em] leading-relaxed text-fc-text whitespace-pre-line">
                            {renderPassageWithHighlight(
                              pText,
                              pIdx === firstMatchedPassageIdx
                            )}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="text-[1em] leading-relaxed text-fc-text whitespace-pre-line">
                        {renderPassageWithHighlight(
                          passages[0] ?? currentUnit.sharedPassageText ?? '',
                          firstMatchedPassageIdx === 0
                        )}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            </div>

            {/* Right Questions */}
            <div style={{ fontSize: reviewFontPx }} className="lg:col-span-6 space-y-4">
              {currentUnit.questions.map((q, idx) => renderQuestionBlock(q, idx))}
            </div>
          </div>
        ) : (
          <div style={{ fontSize: reviewFontPx }} className="max-w-3xl mx-auto space-y-4">
            {/* Shared Audio thật cho cụm Part 3–4 */}
            {(currentUnit.part === 3 || currentUnit.part === 4) ? (() => {
              const resolvedShared = resolveAudioUrl(currentUnit.sharedAudioUrl);
              if (isRealHttpAudioUrl(resolvedShared) && resolvedShared) {
                return (
                  <div className="bg-white border border-fc-divider rounded-xl p-3">
                    <InlineDiagnosticAudioPlayer src={resolvedShared} />
                  </div>
                );
              }
              return currentUnit.sharedAudioUrl ? (
                <div className="bg-white border border-fc-divider rounded-xl px-4 py-3 text-xs text-fc-muted">
                  Đoạn hội thoại/bài nói này chưa gắn file MP3 gốc — xem Audio Script bên dưới sau khi trả lời.
                </div>
              ) : null;
            })() : null}

            {currentUnit.questions.map((q, idx) => renderQuestionBlock(q, idx))}
          </div>
        )}
      </HighlightVocabContainer>

      {/* Bottom Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <button
          type="button"
          disabled={unitIdx <= 0}
          onClick={() => {
            setUnitIdx((i) => Math.max(0, i - 1));
            setActiveEvidenceQId(null);
          }}
          className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-white border border-fc-divider hover:bg-fc-workspace disabled:opacity-40 text-xs sm:text-sm font-bold text-fc-text"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Cụm / Câu trước</span>
        </button>

        <span className="text-xs font-semibold text-fc-muted tabular-nums">
          Phần {unitIdx + 1} / {units.length}
        </span>

        {unitIdx + 1 < units.length ? (
          <button
            type="button"
            onClick={() => {
              setUnitIdx((i) => Math.min(units.length - 1, i + 1));
              setActiveEvidenceQId(null);
            }}
            className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-fc-rail hover:bg-fc-rail-hover text-white text-xs sm:text-sm font-bold"
          >
            <span>Cụm / Câu tiếp theo</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowSummary(true)}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-fc-success hover:bg-fc-success-ink text-white text-xs sm:text-sm font-extrabold"
          >
            <Trophy className="w-4 h-4" />
            <span>Xem tổng kết phiên tự luyện</span>
          </button>
        )}
      </div>

      {/* Student direct Add to Shared Vocab Modal (ZERO pending queue) */}
      <StudentAddSharedVocabModal
        open={Boolean(proposeDraft)}
        draft={proposeDraft}
        pin={pin}
        studentId={studentId}
        defaultSourceLabel={`Tự luyện: ${title}`}
        onClose={() => setProposeDraft(null)}
        onSaved={(res) => {
          onVocabProposed?.(res.card);
          onNotify?.(
            res.message,
            res.outcome === 'added_shared' ? 'success' : 'info'
          );
        }}
      />
    </div>
  );
};
