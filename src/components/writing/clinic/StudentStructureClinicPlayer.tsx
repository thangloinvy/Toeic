import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  GraduationCap,
  Highlighter,
  Layers,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Timer,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ClinicAntiCheatTelemetry,
  StudentClinicSentenceEntry,
  StudentStructureClinicItem,
  StructureClinicSubmissionRecord,
} from '../../../types';
import { PROGRESS_STATUS_META } from '../../../types';
import {
  resolveConceptCheckPoolForClinic,
  resolveErrorFixesForClinic,
  resolveProductionPromptsForClinic,
} from '../../../data/structureClinicSeeds';
import { structureClinicService } from '../../../services/modules/structureClinicService';
import {
  MasteryGateState,
  advanceMasteryGateQuestion,
  initMasteryGateState,
  isMasteryGateComplete,
  submitMasteryGateAnswer,
  toConceptGateTelemetry,
} from '../../../utils/adaptiveMasteryGate';
import {
  computeWordOverlapSimilarity,
  TrapValidationResult,
  shuffleChunksDeterministically,
  validateStudentSentence,
} from '../../../utils/sentenceTrapValidator';
import { StudentFontScaleControl } from '../../student/StudentFontScaleControl';
import { FeedbackReadTracker } from '../../student/FeedbackReadTracker';
import { formatCleanClinicTitle } from '../../../utils/studentUnifiedTasks';
import {
  LucianQuestionFeedbackButton,
  LucianReadingProgressCard,
  LucianReadingSectionItem,
  LucianSelectionAction,
  LucianSelectionTooltip,
  LucianStepper,
  LucianStepItem,
  PedagogicalInkSpan,
} from '../../ui/lucian';
import {
  buildFixedSentenceSegments,
  buildWrongSentenceSegments,
  resolveXrayDiffPairs,
  speakEnglishSentence,
  type XrayTextSegment,
} from '../../../utils/xrayDiffHelper';

import { LinguisticEquationCard } from './LinguisticEquationCard';
import {
  Stage3ErrorDoctor,
  type Stage3ErrorFixResultState,
} from './Stage3ErrorDoctor';
import { Stage4SentenceComposer } from './Stage4SentenceComposer';
import { SyntaxTokenText } from './SyntaxTokenText';

interface StudentStructureClinicPlayerProps {
  clinic: StudentStructureClinicItem;
  student: { id: string; name: string };
  pinCode: string;
  isPreviewMode?: boolean;
  onBack: () => void;
  onSubmitted: (submission: StructureClinicSubmissionRecord) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

type ClinicStage = 1 | 2 | 3 | 4;

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function renderXrayInkSegments(
  segments: XrayTextSegment[],
  keyPrefix: string,
  emphasizedClass = ''
): React.ReactNode {
  let markOrder = 0;
  return (
    <span>
      {segments.map((seg, idx) => {
        if (!seg.inkStyle) {
          return <React.Fragment key={`${keyPrefix}-txt-${idx}`}>{seg.text}</React.Fragment>;
        }
        const delayMs = markOrder * 80;
        markOrder += 1;
        return (
          <PedagogicalInkSpan
            key={`${keyPrefix}-ink-${idx}`}
            style={seg.inkStyle}
            color={seg.color}
            delayMs={delayMs}
            className={emphasizedClass}
          >
            {seg.text}
          </PedagogicalInkSpan>
        );
      })}
    </span>
  );
}

export const StudentStructureClinicPlayer: React.FC<StudentStructureClinicPlayerProps> = ({
  clinic,
  student,
  pinCode,
  isPreviewMode = false,
  onBack,
  onSubmitted,
  onNotify,
}) => {
  const existingSub = clinic.submission;
  const [stage, setStage] = useState<ClinicStage>(1);
  const [unlockedMaxStage, setUnlockedMaxStage] = useState<ClinicStage>(
    isPreviewMode || existingSub?.concept_check_passed ? 4 : 1
  );
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Stage 1: Adaptive Concept Mastery Gate Pool (auto-upgrades legacy seeds)
  const gatePool = useMemo(
    () =>
      resolveConceptCheckPoolForClinic({
        target_structure: clinic.target_structure,
        theory_guide: clinic.theory_guide,
      }),
    [clinic.target_structure, clinic.theory_guide]
  );

  const [gateState, setGateState] = useState<MasteryGateState>(() => {
    const initial = initMasteryGateState(gatePool, `${clinic.id}:${student.id}`);
    if (existingSub?.concept_check_passed && initial.constructOrder.length > 0) {
      const preMastered = { ...initial.constructStatus };
      for (const cid of initial.constructOrder) {
        preMastered[cid] = {
          ...preMastered[cid],
          currentStreak: preMastered[cid].requiredStreak,
          mastered: true,
        };
      }
      return {
        ...initial,
        constructStatus: preMastered,
        phase: 'all_mastered',
      };
    }
    return initial;
  });

  // Countdown timers for 8s Reflection Lock & 15s Theory Review Lock
  const [reflectionLeft, setReflectionLeft] = useState(0);
  const [theoryLockOpen, setTheoryLockOpen] = useState(false);
  const [theoryLockLeft, setTheoryLockLeft] = useState(0);

  useEffect(() => {
    if (reflectionLeft <= 0) return;
    const timer = window.setInterval(() => {
      setReflectionLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [reflectionLeft]);

  useEffect(() => {
    if (!theoryLockOpen || theoryLockLeft <= 0) return;
    const timer = window.setInterval(() => {
      setTheoryLockLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [theoryLockOpen, theoryLockLeft]);

  const allConstructsMastered = useMemo(
    () => gatePool.length === 0 || isMasteryGateComplete(gateState),
    [gatePool.length, gateState]
  );

  useEffect(() => {
    if (allConstructsMastered && unlockedMaxStage < 2) {
      setUnlockedMaxStage(2);
    }
  }, [allConstructsMastered, unlockedMaxStage]);

  const currentGateQuestion = useMemo(
    () => gatePool.find((q) => q.id === gateState.currentQuestionId) ?? null,
    [gatePool, gateState.currentQuestionId]
  );

  const handleSelectGateOption = (chosenOriginalIndex: number) => {
    if (gateState.phase !== 'answering') return;
    const next = submitMasteryGateAnswer(gateState, gatePool, chosenOriginalIndex);
    setGateState(next);

    if (next.phase === 'wrong_locked') {
      setReflectionLeft(next.reflectionLockSeconds);
      if (next.requiresTheoryReview) {
        setTheoryLockLeft(next.theoryReviewLockSeconds || 15);
        setTheoryLockOpen(true);
      }
    }
  };

  const handleAdvanceGate = () => {
    if (gateState.phase === 'wrong_locked' && reflectionLeft > 0) return;
    setGateState((prev) =>
      advanceMasteryGateQuestion(prev, gatePool, `${clinic.id}:${student.id}`)
    );
  };

  // Stage 2: Inline choices & Chunk orderings
  const inlineChoices = clinic.practice_steps.inline_choices ?? [];
  const chunkOrderings = clinic.practice_steps.chunk_orderings ?? [];

  const [inlineSelected, setInlineSelected] = useState<Record<string, string>>(() => {
    const saved = (existingSub?.guided_answers as Record<string, unknown> | undefined)
      ?.inlineSelected;
    return saved && typeof saved === 'object' ? (saved as Record<string, string>) : {};
  });

  const shuffledPools = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const item of chunkOrderings) {
      map[item.id] = shuffleChunksDeterministically(item.chunks, `${clinic.id}:${item.id}`);
    }
    return map;
  }, [chunkOrderings, clinic.id]);

  const [chunkPickedIndices, setChunkPickedIndices] = useState<Record<string, number[]>>({});
  const [chunkChecked, setChunkChecked] = useState<Record<string, boolean>>({});

  // Stage 3: Error Doctor (auto-upgrades legacy DB clinics to A/B/C/D interactive mode)
  const errorFixes = useMemo(() => resolveErrorFixesForClinic(clinic), [clinic]);
  const [errorFixTexts, setErrorFixTexts] = useState<Record<string, string>>(() => {
    const saved = (existingSub?.guided_answers as Record<string, unknown> | undefined)
      ?.errorFixTexts;
    return saved && typeof saved === 'object' ? (saved as Record<string, string>) : {};
  });
  const [errorFixResults, setErrorFixResults] = useState<
    Record<string, Stage3ErrorFixResultState>
  >({});

  // Stage 4: Production Prompts + Trap Assistant + Telemetry
  const productionPrompts = useMemo(
    () => resolveProductionPromptsForClinic(clinic),
    [clinic]
  );
  const [sentences, setSentences] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const entry of existingSub?.student_sentences ?? []) {
      map[entry.prompt_id] = entry.sentence;
    }
    return map;
  });
  const [trapResults, setTrapResults] = useState<Record<string, TrapValidationResult>>({});
  const [trapWarningCounts, setTrapWarningCounts] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const entry of existingSub?.student_sentences ?? []) {
      map[entry.prompt_id] = entry.trap_warnings_triggered || 0;
    }
    return map;
  });
  const [selfFixedCounts, setSelfFixedCounts] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const entry of existingSub?.student_sentences ?? []) {
      map[entry.prompt_id] = entry.self_fixed_traps || 0;
    }
    return map;
  });
  const [failedCheckCounts, setFailedCheckCounts] = useState<Record<string, number>>({});
  const [revealedHintsByPrompt, setRevealedHintsByPrompt] = useState<
    Record<string, string[]>
  >(() => {
    const map: Record<string, string[]> = {};
    for (const entry of existingSub?.student_sentences ?? []) {
      if (Array.isArray(entry.revealed_scaffold_hints) && entry.revealed_scaffold_hints.length > 0) {
        map[entry.prompt_id] = entry.revealed_scaffold_hints;
      }
    }
    return map;
  });

  // Anti-cheat telemetry
  const [blockedPasteCount, setBlockedPasteCount] = useState(
    existingSub?.anti_cheat_telemetry?.blocked_paste_count ?? 0
  );
  const [tabSwitchCount, setTabSwitchCount] = useState(
    existingSub?.anti_cheat_telemetry?.tab_switch_count ?? 0
  );
  const [typingSeconds, setTypingSeconds] = useState(
    existingSub?.anti_cheat_telemetry?.typing_seconds ?? 0
  );
  const lastKeystrokeAtRef = useRef<number>(0);
  const [submitting, setSubmitting] = useState(false);

  const didMountStageRef = useRef(false);
  useEffect(() => {
    if (!didMountStageRef.current) {
      didMountStageRef.current = true;
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [stage]);

  useEffect(() => {
    if (stage < 3) return;
    const handleVisibility = () => {
      if (document.hidden) {
        setTabSwitchCount((c) => c + 1);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [stage]);

  useEffect(() => {
    if (stage < 3) return;
    const timer = window.setInterval(() => {
      if (Date.now() - lastKeystrokeAtRef.current <= 6000) {
        setTypingSeconds((s) => s + 1);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [stage]);

  const handleBlockedPasteOrDrop = (e: React.ClipboardEvent | React.DragEvent) => {
    e.preventDefault();
    setBlockedPasteCount((c) => c + 1);
    onNotify?.(
      'Em hãy tự gõ câu bằng lời của mình để ghi nhớ cấu trúc sâu hơn nhé!',
      'info'
    );
  };

  const guidedScoreSummary = useMemo(() => {
    let total = 0;
    let correct = 0;
    for (const ic of inlineChoices) {
      total += 1;
      if (inlineSelected[ic.id] === ic.correct_option) correct += 1;
    }
    for (const co of chunkOrderings) {
      total += 1;
      const pool = shuffledPools[co.id] ?? co.chunks;
      const picked = chunkPickedIndices[co.id] ?? [];
      const built = picked.map((idx) => pool[idx]).join(' ').trim();
      if (
        built.replace(/[.!?]+$/, '').toLowerCase() ===
        co.correct_sentence.replace(/[.!?]+$/, '').toLowerCase()
      ) {
        correct += 1;
      }
    }
    for (const ef of errorFixes) {
      total += 1;
      if (errorFixResults[ef.id]?.passed) correct += 1;
    }
    return { correct, total };
  }, [
    inlineChoices,
    inlineSelected,
    chunkOrderings,
    shuffledPools,
    chunkPickedIndices,
    errorFixes,
    errorFixResults,
  ]);

  const handleCheckProductionPrompt = (promptId: string) => {
    const promptObj = productionPrompts.find((p) => p.id === promptId);
    const text = sentences[promptId] ?? '';
    const prevResult = trapResults[promptId];
    const res = validateStudentSentence(text, clinic.trap_rules, {
      extraMustIncludeAny: promptObj?.must_include_any,
    });
    setTrapResults((prev) => ({ ...prev, [promptId]: res }));

    if (!res.isValid) {
      setTrapWarningCounts((prev) => ({
        ...prev,
        [promptId]: (prev[promptId] ?? 0) + 1,
      }));
      setFailedCheckCounts((prev) => ({
        ...prev,
        [promptId]: (prev[promptId] ?? 0) + 1,
      }));
    } else if (prevResult && !prevResult.isValid) {
      setSelfFixedCounts((prev) => ({
        ...prev,
        [promptId]: (prev[promptId] ?? 0) + 1,
      }));
    }
    return res;
  };

  const handleSubmitClinic = async () => {
    if (!allConstructsMastered) {
      onNotify?.(
        'Em cần làm chủ đủ các khía cạnh ở Cổng Kiểm định Hiểu sâu Chặng 1 trước khi nộp bài.',
        'error'
      );
      setStage(1);
      return;
    }

    const sentenceEntries: StudentClinicSentenceEntry[] = [];
    let hasInvalidPrompt = false;
    let hasSampleCopy = false;

    for (const promptObj of productionPrompts) {
      const text = (sentences[promptObj.id] ?? '').trim();
      const prevRes = trapResults[promptObj.id];
      const res = validateStudentSentence(text, clinic.trap_rules, {
        extraMustIncludeAny: promptObj.must_include_any,
      });
      setTrapResults((prev) => ({ ...prev, [promptObj.id]: res }));

      if (
        prevRes?.isValid &&
        promptObj.sample_answer_en?.trim() &&
        computeWordOverlapSimilarity(text, promptObj.sample_answer_en) > 0.85
      ) {
        hasSampleCopy = true;
      }

      let warnCount = trapWarningCounts[promptObj.id] ?? 0;
      let fixedCount = selfFixedCounts[promptObj.id] ?? 0;

      if (!res.isValid) {
        hasInvalidPrompt = true;
        warnCount += 1;
        setTrapWarningCounts((prev) => ({ ...prev, [promptObj.id]: warnCount }));
        setFailedCheckCounts((prev) => ({
          ...prev,
          [promptObj.id]: (prev[promptObj.id] ?? 0) + 1,
        }));
      } else if (prevRes && !prevRes.isValid) {
        fixedCount += 1;
        setSelfFixedCounts((prev) => ({ ...prev, [promptObj.id]: fixedCount }));
      }

      sentenceEntries.push({
        prompt_id: promptObj.id,
        prompt_label: promptObj.topic_label,
        sentence: text,
        trap_warnings_triggered: warnCount,
        self_fixed_traps: fixedCount,
        passed_local_validator: res.isValid,
        revealed_scaffold_hints: revealedHintsByPrompt[promptObj.id] ?? [],
      });
    }

    if (hasSampleCopy) {
      onNotify?.(
        'Em hãy diễn đạt bằng ý và từ vựng của riêng em thay vì chép nguyên câu mẫu nhé!',
        'error'
      );
      return;
    }

    if (hasInvalidPrompt) {
      onNotify?.(
        'Một số câu tự đặt còn cần điều chỉnh thêm theo gợi ý bên dưới nhé!',
        'error'
      );
      return;
    }

    setSubmitting(true);
    try {
      const telemetry: ClinicAntiCheatTelemetry = {
        blocked_paste_count: blockedPasteCount,
        tab_switch_count: tabSwitchCount,
        typing_seconds: typingSeconds,
      };
      const saved = await structureClinicService.submitStudentStructureClinic(
        pinCode,
        clinic.id,
        {
          conceptCheckPassed: allConstructsMastered,
          guidedAnswers: {
            inlineSelected,
            errorFixTexts,
            chunkPickedIndices,
            concept_gate_telemetry: toConceptGateTelemetry(gateState),
          },
          guidedScoreCorrect: guidedScoreSummary.correct,
          guidedScoreTotal: guidedScoreSummary.total,
          studentSentences: sentenceEntries,
          antiCheatTelemetry: telemetry,
        },
        { isPreview: isPreviewMode, studentId: student.id }
      );
      onNotify?.(
        isPreviewMode
          ? 'Đã mô phỏng nộp Phiếu Cấu trúc (Chế độ Xem thử · Không lưu CSDL).'
          : 'Tuyệt vời! Em đã vượt qua 4 chặng và gửi bài cho Giáo viên!',
        'success'
      );
      onSubmitted(saved);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể nộp Phiếu Cấu trúc.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Stage 1 highlight notes, TTS state & feedback toast
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [savedHighlights, setSavedHighlights] = useState<string[]>([]);
  const [copiedFormulaId, setCopiedFormulaId] = useState<string | null>(null);
  const [selectionToast, setSelectionToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const showSelectionToast = (msg: string) => {
    setSelectionToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setSelectionToast(null), 2400);
  };

  const handleCopyFormulaExample = (formulaId: string, exampleEn: string) => {
    if (!exampleEn.trim()) return;
    navigator.clipboard
      ?.writeText(exampleEn)
      .then(() => {
        setCopiedFormulaId(formulaId);
        if (copyTimerRef.current !== null) {
          window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => {
          setCopiedFormulaId((curr) => (curr === formulaId ? null : curr));
        }, 1800);
        showSelectionToast('Đã copy câu ví dụ mẫu!');
        onNotify?.('Đã copy câu ví dụ mẫu!', 'success');
      })
      .catch(() => {
        showSelectionToast('Không thể truy cập clipboard.');
      });
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined') {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handlePlayXrayAudio = (id: string, sentence: string) => {
    if (speakingId === id && typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(id);
    speakEnglishSentence(sentence, () => {
      setSpeakingId((curr) => (curr === id ? null : curr));
    });
  };

  const stage1SelectionActions: LucianSelectionAction[] = [
    {
      id: 'highlight-evidence',
      label: 'Tô sáng ghi nhớ',
      icon: Highlighter,
      accentHex: '#D6731E',
      onSelect: (ctx) => {
        setSavedHighlights((prev) =>
          prev.includes(ctx.selectedText) ? prev : [...prev, ctx.selectedText]
        );
        showSelectionToast('Đã tô sáng cụm cần nhớ!');
      },
    },
    {
      id: 'copy-text',
      label: 'Copy',
      icon: Copy,
      onSelect: (ctx) => {
        void navigator.clipboard?.writeText(ctx.selectedText);
        showSelectionToast('Đã copy cụm cấu trúc!');
      },
    },
  ];

  const stagesMeta: Array<{ num: ClinicStage; label: string }> = [
    { num: 1, label: 'Chặng 1 · Giải mã & Kiểm định' },
    { num: 2, label: 'Chặng 2 · Lắp khung câu' },
    { num: 3, label: 'Chặng 3 · Bác sĩ Bắt bệnh' },
    { num: 4, label: 'Chặng 4 · Viết câu thực chiến' },
  ];

  const masteredConstructsCount = useMemo(
    () =>
      gateState.constructOrder.filter((cid) => gateState.constructStatus[cid]?.mastered)
        .length,
    [gateState]
  );
  const stage2DoneCount = useMemo(() => {
    let done = 0;
    for (const ic of inlineChoices) {
      if (inlineSelected[ic.id] === ic.correct_option) done += 1;
    }
    for (const co of chunkOrderings) {
      const pool = shuffledPools[co.id] ?? co.chunks;
      const picked = chunkPickedIndices[co.id] ?? [];
      const built = picked.map((idx) => pool[idx]).join(' ').trim();
      if (
        built.replace(/[.!?]+$/, '').toLowerCase() ===
        co.correct_sentence.replace(/[.!?]+$/, '').toLowerCase()
      ) {
        done += 1;
      }
    }
    return done;
  }, [inlineChoices, inlineSelected, chunkOrderings, shuffledPools, chunkPickedIndices]);
  const stage2TotalCount = inlineChoices.length + chunkOrderings.length;
  const stage3DoneCount = useMemo(
    () => errorFixes.filter((ef) => errorFixResults[ef.id]?.passed).length,
    [errorFixes, errorFixResults]
  );
  const stage4DoneCount = useMemo(
    () => productionPrompts.filter((p) => trapResults[p.id]?.isValid).length,
    [productionPrompts, trapResults]
  );

  const subStatusMeta = existingSub
    ? PROGRESS_STATUS_META[existingSub.workflow_status]
    : null;

  const resolvedPersonalNote =
    clinic.student_personal_notes?.[student.id]?.trim() ||
    clinic.teacher_personal_note?.trim() ||
    '';

  return (
    <div className="student-portal-root max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 pt-7 pb-20 relative">
      <div className="lg:grid lg:grid-cols-12 lg:gap-8 lg:items-start space-y-6 lg:space-y-0">
        {/* ===================== LEFT MAIN STUDIO COLUMN (8 COLS) ===================== */}
        <div className="lg:col-span-8 space-y-6 min-w-0">
          {/* Top Bar */}
          <div className="bg-[var(--ux-surface)] border border-[var(--ux-line)] rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={onBack}
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--ux-page)] hover:bg-slate-200/70 text-[var(--ux-ink)] text-sm sm:text-base font-bold border border-[var(--ux-line)] transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Quay lại</span>
                </button>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#EAF8F2] text-[#0B7352] border border-[#119C72]/25 text-xs sm:text-sm font-bold">
                      <Stethoscope className="w-4 h-4" />
                      <span>Phòng khám Cấu trúc</span>
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-[var(--ux-ink-2)]">
                      {clinic.cefr_or_band}
                    </span>
                    {subStatusMeta ? (
                      <span
                        className={`px-3 py-1 rounded-full border text-xs sm:text-sm font-bold ${subStatusMeta.badgeClass}`}
                      >
                        {subStatusMeta.label}
                      </span>
                    ) : null}
                  </div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[var(--ux-ink)] mt-1.5 leading-snug">
                    {formatCleanClinicTitle(clinic)}
                  </h2>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <StudentFontScaleControl />
                {stage >= 2 ? (
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    className="lg:hidden min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--ux-accent)]/10 border border-[var(--ux-accent)]/30 text-[var(--ux-accent)] hover:bg-[var(--ux-accent)]/15 text-sm font-bold shadow-2xs"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>Sổ tay Công thức</span>
                  </button>
                ) : null}
                {isPreviewMode ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-100 text-amber-950 text-xs sm:text-sm font-bold">
                    <Eye className="w-4 h-4" /> Xem thử
                  </span>
                ) : null}
              </div>
            </div>

            {/* 4-Stage Stepper (Lucian #042) */}
            <LucianStepper
              steps={stagesMeta.map((st): LucianStepItem => {
                const unlocked =
                  isPreviewMode ||
                  st.num === 1 ||
                  st.num <= unlockedMaxStage ||
                  allConstructsMastered;
                return {
                  id: `stage-${st.num}`,
                  label: st.label,
                  shortLabel: `Chặng ${st.num}`,
                  unlocked,
                  completed:
                    st.num < stage || (allConstructsMastered && st.num !== stage),
                };
              })}
              activeIndex={stage - 1}
              onStepClick={(idx) => {
                const target = stagesMeta[idx];
                if (!target) return;
                const unlocked =
                  isPreviewMode ||
                  target.num === 1 ||
                  target.num <= unlockedMaxStage ||
                  allConstructsMastered;
                if (unlocked) setStage(target.num);
              }}
            />
          </div>

          {/* Mobile-Only Teacher Personal Note Coaching Card (< 1024px) */}
          {resolvedPersonalNote ? (
            <div className="lg:hidden bg-[#FFFDF7] border border-amber-200/90 rounded-2xl p-4 sm:p-5 flex items-start gap-3.5 shadow-2xs">
              <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
                <GraduationCap className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
                  Lời nhắn từ Thầy/Cô
                </div>
                <p className="text-[15px] leading-relaxed text-[var(--ux-ink)] font-medium">
                  {resolvedPersonalNote}
                </p>
              </div>
            </div>
          ) : null}

      {existingSub &&
      (existingSub.workflow_status === 'needs_redo' ||
        existingSub.workflow_status === 'completed') &&
      (existingSub.teacher_feedback ||
        (existingSub.sentence_corrections?.length ?? 0) > 0) ? (
        <div
          className={`rounded-2xl p-5 md:p-6 border-2 space-y-3 ${
            existingSub.workflow_status === 'needs_redo'
              ? 'bg-rose-50 border-rose-300 text-slate-900'
              : 'bg-emerald-50 border-emerald-300 text-slate-900'
          }`}
        >
          <div className="flex items-center gap-2 text-base md:text-lg font-extrabold">
            {existingSub.workflow_status === 'needs_redo' ? (
              <>
                <RotateCcw className="w-5 h-5 text-rose-600" />
                <span>Giáo viên yêu cầu chỉnh sửa lại Chặng 4 (Cần sửa Redo)</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span>Nhận xét của Giáo viên cho bài nộp này</span>
              </>
            )}
          </div>
          {existingSub.teacher_feedback ? (
            <p className="text-base md:text-[17px] leading-relaxed">
              {existingSub.teacher_feedback}
            </p>
          ) : null}
          {existingSub.sentence_corrections &&
          existingSub.sentence_corrections.length > 0 ? (
            <div className="space-y-2.5 pt-1">
              {existingSub.sentence_corrections.map((corr, i) => (
                <div
                  key={`${corr.prompt_id}-${i}`}
                  className="bg-white border-2 border-slate-200 rounded-xl p-4 text-base space-y-1.5 text-slate-900 leading-relaxed"
                >
                  <div className="font-bold">
                    Câu {i + 1}:{' '}
                    <span
                      className={
                        corr.verdict === 'great'
                          ? 'text-emerald-700'
                          : corr.verdict === 'needs_polish'
                            ? 'text-amber-700'
                            : 'text-rose-700'
                      }
                    >
                      {corr.verdict === 'great'
                        ? 'Rất tốt'
                        : corr.verdict === 'needs_polish'
                          ? 'Chỉnh cho tự nhiên hơn'
                          : 'Chưa chuẩn'}
                    </span>
                  </div>
                  {corr.comment_vi ? <div>{corr.comment_vi}</div> : null}
                  {corr.upgraded_sentence ? (
                    <div className="text-emerald-900 font-bold">
                      Câu gợi ý nâng cấp: {corr.upgraded_sentence}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
          <FeedbackReadTracker
            studentId={student.id}
            moduleType="structure_clinic"
            sourceId={clinic.id}
            isPreviewMode={isPreviewMode}
            onNotify={onNotify}
          />
        </div>
      ) : null}

      {/* ===================== STAGE 1: THEORY + X-RAY + ADAPTIVE MASTERY GATE ===================== */}
      {stage === 1 ? (
        <div className="space-y-6">
          <LucianSelectionTooltip
            enabled
            actions={stage1SelectionActions}
            toastMessage={selectionToast}
          >
            <LucianReadingProgressCard
              title="Bài giảng Bản chất & Kiểm định Chặng 1"
              subtitle="Bôi đen cụm tiếng Anh bất kỳ để tô sáng ghi nhớ; đọc đến cuối để hoàn thành vòng tiến độ."
              badge={clinic.cefr_or_band}
              completionMessage="Tuyệt vời! Em đã đọc hết lý thuyết và sẵn sàng vượt qua Cổng Kiểm định."
              headerExtra={
                savedHighlights.length > 0 ? (
                  <span className="px-2.5 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-950 text-[12px] font-bold">
                    Đã tô {savedHighlights.length} cụm
                  </span>
                ) : null
              }
              sections={(() => {
                const secs: LucianReadingSectionItem[] = [
                  {
                    id: 'core',
                    label: 'Bản chất',
                    content: (
                      <LinguisticEquationCard
                        coreMeaningVi={clinic.theory_guide.core_meaning_vi}
                        registerNoteVi={clinic.theory_guide.core_register_note_vi}
                        footerSlot={
                          savedHighlights.length > 0 ? (
                            <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--ux-line)]">
                              {savedHighlights.map((snippet, idx) => (
                                <span
                                  key={`${snippet}-${idx}`}
                                  className="lucian-hl-mark text-[14px] font-bold text-slate-900"
                                >
                                  {snippet}
                                </span>
                              ))}
                            </div>
                          ) : null
                        }
                      />
                    ),
                  },
                  {
                    id: 'formulas',
                    label: 'Công thức màu',
                    content: (
                      <div className="space-y-4">
                        <h3 className="text-lg md:text-xl font-extrabold text-slate-900 flex items-center gap-2">
                          <Sparkles className="w-5 h-5 text-[var(--ux-accent)] shrink-0" />
                          <span>Công thức tách mảnh trực quan (Đừng dịch từng chữ!)</span>
                        </h3>
                        <div className="grid grid-cols-1 gap-4">
                          {clinic.theory_guide.formulas.map((f) => {
                            const isCopied = copiedFormulaId === f.id;
                            return (
                              <div
                                key={f.id}
                                className="rounded-2xl bg-white ring-1 ring-[var(--ux-line)] border border-[var(--ux-line)] p-5 md:p-6 space-y-3.5 shadow-[0_12px_30px_-20px_var(--ux-shadow)]"
                              >
                                <div className="text-base md:text-lg font-extrabold text-[var(--ux-accent)]">
                                  {f.label}
                                </div>
                                <div className="rounded-xl bg-[#F8F7FC] border border-[#6A57F2]/15 px-4 py-3.5 text-base sm:text-lg font-bold text-[#16151B] leading-relaxed">
                                  <SyntaxTokenText text={f.formula_pattern} mode="formula" />
                                </div>
                                <p className="text-sm sm:text-base leading-relaxed text-slate-700">
                                  <SyntaxTokenText text={f.usage_note_vi} mode="note" />
                                </p>
                                <div className="rounded-xl bg-[#F4FBF8] border border-[#119C72]/25 p-4 space-y-2">
                                  <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-start gap-2 min-w-0">
                                      <CheckCircle2
                                        className="w-5 h-5 text-[var(--ux-mint)] shrink-0 mt-0.5"
                                        aria-hidden="true"
                                      />
                                      <span className="text-base sm:text-lg font-semibold text-emerald-950 leading-relaxed">
                                        {f.good_example_en}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCopyFormulaExample(f.id, f.good_example_en)
                                      }
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-bold shrink-0 transition-colors ${
                                        isCopied
                                          ? 'bg-emerald-600 text-white border-emerald-600'
                                          : 'bg-white text-emerald-900 border-emerald-200 hover:bg-emerald-50'
                                      }`}
                                      title="Copy câu ví dụ mẫu"
                                    >
                                      {isCopied ? (
                                        <>
                                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                          <span>Đã copy</span>
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                          <span>Copy ví dụ</span>
                                        </>
                                      )}
                                    </button>
                                  </div>
                                  <div className="text-sm sm:text-base leading-relaxed text-emerald-900 pl-7">
                                    → {f.good_example_vi}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ),
                  },
                ];

                if (clinic.theory_guide.xray_mistakes.length > 0) {
                  secs.push({
                    id: 'xray',
                    label: 'Soi lỗi X-Ray',
                    content: (
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <h3 className="text-lg md:text-xl font-extrabold text-slate-900 flex items-center gap-2">
                            <Stethoscope className="w-5 h-5 text-[var(--ux-danger)] shrink-0" />
                            <span>Soi lỗi X-Ray: Vì sao viết sai &amp; Cách chữa dứt điểm</span>
                          </h3>
                        </div>
                        <div className="space-y-5">
                          {clinic.theory_guide.xray_mistakes.map((x) => {
                            const wrongSegments = buildWrongSentenceSegments(x);
                            const fixedSegments = buildFixedSentenceSegments(x);
                            const diffPairs = resolveXrayDiffPairs(x);
                            const speakMainId = `${x.id}-main`;
                            const speakAltId = `${x.id}-alt`;

                            return (
                              <div
                                key={x.id}
                                className="bg-[var(--ux-surface)] border border-[var(--ux-line)] rounded-2xl p-5 md:p-6 space-y-4 shadow-xs"
                              >
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  <div className="rounded-xl bg-[#FFF5F5] border-2 border-rose-200/80 p-4 md:p-5 space-y-2.5">
                                    <div className="flex items-center gap-2 text-sm font-extrabold text-rose-900">
                                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-rose-100 text-[var(--ux-danger)] shrink-0">
                                        <XCircle className="w-4 h-4" aria-hidden="true" />
                                      </span>
                                      <span>Câu dễ mắc bẫy</span>
                                    </div>
                                    <div className="text-[17px] md:text-lg leading-[1.75] text-rose-950 font-medium">
                                      {renderXrayInkSegments(
                                        wrongSegments,
                                        `wrong-${x.id}`,
                                        'font-semibold text-rose-950'
                                      )}
                                    </div>
                                  </div>

                                  <div className="rounded-xl bg-[#F2FBF7] border-2 border-emerald-200/80 p-4 md:p-5 space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-900">
                                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-[var(--ux-mint)] shrink-0">
                                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                                        </span>
                                        <span>Sửa chuẩn tự nhiên</span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handlePlayXrayAudio(speakMainId, x.fixed_sentence)}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border transition-colors ${
                                          speakingId === speakMainId
                                            ? 'bg-emerald-600 text-white border-emerald-600'
                                            : 'bg-white/90 text-emerald-900 border-emerald-200 hover:bg-emerald-100/70'
                                        }`}
                                        title="Nghe phát âm mẫu"
                                      >
                                        <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                                        <span>{speakingId === speakMainId ? 'Đang đọc...' : 'Nghe nhịp câu'}</span>
                                      </button>
                                    </div>
                                    <div className="text-[17px] md:text-lg leading-[1.75] text-emerald-950 font-semibold">
                                      {renderXrayInkSegments(
                                        fixedSegments,
                                        `fix-${x.id}`,
                                        'font-bold text-emerald-950'
                                      )}
                                    </div>
                                    {x.alternative_fixed_sentence ? (
                                      <div className="pt-2.5 border-t border-emerald-200/80 space-y-1.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <span className="text-xs font-extrabold uppercase tracking-wide text-emerald-800">
                                            Cách 2 · Đổi chủ thể
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handlePlayXrayAudio(
                                                speakAltId,
                                                x.alternative_fixed_sentence ?? ''
                                              )
                                            }
                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] font-bold border transition-colors ${
                                              speakingId === speakAltId
                                                ? 'bg-emerald-600 text-white border-emerald-600'
                                                : 'bg-white/90 text-emerald-900 border-emerald-200 hover:bg-emerald-100/70'
                                            }`}
                                          >
                                            <Volume2 className="w-3 h-3" aria-hidden="true" />
                                            <span>{speakingId === speakAltId ? 'Đang đọc...' : 'Nghe nhịp câu'}</span>
                                          </button>
                                        </div>
                                        <div className="text-base leading-relaxed text-emerald-900 font-medium">
                                          {x.alternative_fixed_sentence}
                                        </div>
                                      </div>
                                    ) : null}
                                  </div>
                                </div>

                                {diffPairs.length > 0 ? (
                                  <div className="flex flex-wrap items-center gap-2">
                                    {diffPairs.map((pair, pIdx) => (
                                      <div
                                        key={`${x.id}-pair-${pIdx}`}
                                        className="inline-flex flex-wrap items-center gap-1.5 rounded-xl bg-[#FAF9F7] border border-[var(--ux-line)] px-3 py-1.5 text-sm shadow-2xs"
                                      >
                                        <span
                                          className={`inline-flex items-center gap-1 rounded-md bg-rose-50 border border-rose-200/80 px-2 py-0.5 font-semibold text-rose-800 ${
                                            pair.is_delete ? 'line-through decoration-rose-500/80' : ''
                                          }`}
                                        >
                                          {pair.is_delete ? (
                                            <X className="w-3 h-3 text-[var(--ux-danger)] shrink-0" aria-hidden="true" />
                                          ) : null}
                                          <span>{pair.from}</span>
                                        </span>
                                        {pair.from_note ? (
                                          <span className="text-xs font-medium text-slate-500">
                                            ({pair.from_note})
                                          </span>
                                        ) : null}
                                        <ArrowRight
                                          className="w-3.5 h-3.5 text-slate-400 shrink-0"
                                          aria-hidden="true"
                                        />
                                        <span className="inline-flex items-center rounded-md bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 font-bold text-emerald-900">
                                          {pair.to}
                                        </span>
                                        {pair.to_note ? (
                                          <span className="text-xs font-medium text-emerald-800/80">
                                            ({pair.to_note})
                                          </span>
                                        ) : null}
                                      </div>
                                    ))}
                                  </div>
                                ) : null}

                                <div className="text-base leading-relaxed text-slate-900 bg-[var(--ux-page)] border border-[var(--ux-line)] rounded-xl p-4">
                                  <span className="font-extrabold text-slate-950 mr-1.5">
                                    Giải phẫu lỗi:
                                  </span>
                                  <SyntaxTokenText text={x.why_wrong_vi} mode="note" />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ),
                  });
                }

                secs.push({
                  id: 'gate',
                  label: 'Kiểm định',
                  content: (
                    <div className="bg-white border-2 border-indigo-300 rounded-2xl p-5 md:p-6 space-y-5 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-lg md:text-xl font-extrabold text-slate-900">
                            <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0" />
                            <span>Cổng Kiểm định Hiểu sâu (Chống khoanh đại)</span>
                          </div>
                          <p className="text-base text-slate-700 leading-relaxed">
                            Vượt qua đủ cả {gateState.constructOrder.length || 1} khía cạnh bản chất để mở khóa luyện tập. Nếu chọn sai câu nào, câu đó sẽ khóa ngay và yêu cầu đúng 2 câu mới liên tiếp!
                          </p>
                        </div>
                        {allConstructsMastered ? (
                          <button
                            type="button"
                            onClick={() =>
                              setGateState(
                                initMasteryGateState(
                                  gatePool,
                                  `${clinic.id}:${student.id}:${Date.now()}`
                                )
                              )
                            }
                            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold"
                          >
                            <RotateCcw className="w-4 h-4" />
                            <span>Kiểm định lại từ đầu</span>
                          </button>
                        ) : null}
                      </div>

                      {gateState.constructOrder.length > 0 ? (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          {gateState.constructOrder.map((cid) => {
                            const cs = gateState.constructStatus[cid];
                            const isCurrent =
                              currentGateQuestion?.construct_id === cid &&
                              !allConstructsMastered;
                            return (
                              <div
                                key={cid}
                                className={`p-3.5 rounded-xl border-2 space-y-1 transition-all ${
                                  cs.mastered
                                    ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                                    : isCurrent
                                      ? 'bg-indigo-50 border-indigo-400 text-indigo-950'
                                      : 'bg-slate-50 border-slate-200 text-slate-800'
                                }`}
                              >
                                <div className="text-sm font-extrabold">
                                  {cs.construct_label_vi}
                                </div>
                                <div className="text-sm font-semibold">
                                  {cs.mastered ? (
                                    <span className="text-emerald-800">✅ Đã làm chủ</span>
                                  ) : cs.requiredStreak === 2 ? (
                                    <span className="text-amber-800">
                                      🔁 Đang thử thách lại: Đúng {cs.currentStreak}/2 câu liên tiếp
                                    </span>
                                  ) : isCurrent ? (
                                    <span className="text-indigo-700">⏳ Đang kiểm định...</span>
                                  ) : (
                                    <span className="text-slate-600">Chờ kiểm định</span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : null}

                      {allConstructsMastered ? (
                        <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-300 p-5 md:p-6 space-y-3">
                          <div className="flex items-center gap-2 text-lg font-extrabold text-emerald-950">
                            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                            <span>Xuất sắc! Em đã làm chủ đầy đủ bản chất cấu trúc.</span>
                          </div>
                          <p className="text-base text-emerald-900 leading-relaxed">
                            {gateState.totalMistakes === 0
                              ? 'Em đã chinh phục sạch sẽ các khía cạnh mà không mắc lỗi nào!'
                              : `Em đã hoàn tất sau ${gateState.totalAttempts} lượt trả lời (${gateState.totalMistakes} lần rút kinh nghiệm và sửa thành công).`}
                          </p>
                        </div>
                      ) : currentGateQuestion ? (
                        <div className="rounded-2xl border-2 border-slate-200 p-5 md:p-6 space-y-4 bg-slate-50/60">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="px-3 py-1 rounded-lg bg-indigo-100 text-indigo-900 text-sm font-bold">
                              {currentGateQuestion.construct_label_vi}
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              {currentGateQuestion.scenario_en ? (
                                <span className="text-sm font-mono font-semibold text-slate-700 bg-white px-3 py-1 rounded-lg border border-slate-200">
                                  Tình huống: {currentGateQuestion.scenario_en}
                                </span>
                              ) : null}
                              <LucianQuestionFeedbackButton
                                moduleType="structure_clinic"
                                containerId={clinic.id}
                                containerTitle={clinic.title}
                                itemId={currentGateQuestion.id}
                                itemLabel={`Chặng 1 · Kiểm định (${currentGateQuestion.construct_label_vi})`}
                                studentId={student.id}
                                studentName={student.name}
                                isPreviewMode={isPreviewMode}
                                compact
                                contextSnapshot={{
                                  question_text: currentGateQuestion.prompt_vi,
                                  options: currentGateQuestion.options.reduce<Record<string, string>>(
                                    (acc, o, i) => ({
                                      ...acc,
                                      [OPTION_LETTERS[i] ?? String(i + 1)]: o,
                                    }),
                                    {}
                                  ),
                                  student_answer:
                                    gateState.lastChosenOriginalIndex !== null
                                      ? currentGateQuestion.options[
                                          gateState.lastChosenOriginalIndex
                                        ] ?? null
                                      : null,
                                }}
                              />
                            </div>
                          </div>

                          <div className="text-base md:text-lg font-bold text-slate-900 leading-relaxed">
                            {currentGateQuestion.prompt_vi}
                          </div>

                          <div className="space-y-3">
                            {gateState.displayOptions.map((opt, visIdx) => {
                              const isPicked =
                                gateState.lastChosenOriginalIndex === opt.originalIndex;
                              const locked = gateState.phase !== 'answering';
                              const isCorrectVisual =
                                gateState.phase === 'correct_feedback' && isPicked;
                              const isWrongVisual =
                                gateState.phase === 'wrong_locked' && isPicked;

                              return (
                                <button
                                  key={`${currentGateQuestion.id}-vis-${visIdx}`}
                                  type="button"
                                  disabled={locked}
                                  onClick={() => handleSelectGateOption(opt.originalIndex)}
                                  className={`w-full text-left min-h-[54px] px-4 py-3.5 sm:px-5 sm:py-4 rounded-xl border-2 text-base md:text-[17px] leading-relaxed transition-all flex items-start gap-3 ${
                                    isCorrectVisual
                                      ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-bold'
                                      : isWrongVisual
                                        ? 'bg-rose-50 border-rose-500 text-rose-950 font-semibold'
                                        : locked
                                          ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                                          : 'bg-white border-slate-300 text-slate-900 font-medium hover:border-indigo-500 hover:bg-indigo-50/30'
                                  }`}
                                >
                                  <span
                                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-sm font-extrabold shrink-0 mt-0.5 ${
                                      isCorrectVisual
                                        ? 'bg-emerald-600 text-white'
                                        : isWrongVisual
                                          ? 'bg-rose-600 text-white'
                                          : 'bg-slate-200 text-slate-900'
                                    }`}
                                  >
                                    {OPTION_LETTERS[visIdx] ?? visIdx + 1}
                                  </span>
                                  <span className="flex-1">{opt.text}</span>
                                </button>
                              );
                            })}
                          </div>

                          {gateState.phase === 'correct_feedback' ? (
                            <div className="rounded-xl bg-emerald-50 border-2 border-emerald-300 p-4 space-y-3">
                              <div className="text-base md:text-[17px] leading-relaxed text-emerald-950 font-medium">
                                ✅ {gateState.lastDiagnosticFeedbackVi}
                              </div>
                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  onClick={handleAdvanceGate}
                                  className="min-h-[48px] inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-bold"
                                >
                                  <span>Tiếp tục câu kiểm định tiếp theo</span>
                                  <ArrowRight className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          ) : null}

                          {gateState.phase === 'wrong_locked' ? (
                            <div className="rounded-xl bg-amber-50 border-2 border-amber-400 p-4 md:p-5 space-y-3.5">
                              <div className="flex items-start gap-2.5 text-amber-950">
                                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-1" />
                                <div className="space-y-1.5">
                                  <div className="text-base font-extrabold">
                                    Chẩn đoán lỗi trên phương án em vừa chọn (Câu này đã khóa để chống đoán mò):
                                  </div>
                                  <p className="text-base md:text-[17px] leading-relaxed text-slate-900">
                                    {gateState.lastDiagnosticFeedbackVi}
                                  </p>
                                  <p className="text-sm font-bold text-amber-900">
                                    📌 Lưu ý: Khía cạnh này sẽ nâng lên yêu cầu trả lời đúng <b>2 câu mới liên tiếp</b> để chứng minh em thực sự hiểu bài.
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                                <button
                                  type="button"
                                  disabled={reflectionLeft > 0}
                                  onClick={handleAdvanceGate}
                                  className={`min-h-[50px] inline-flex items-center gap-2 px-5 py-3 rounded-xl text-base font-bold transition-all ${
                                    reflectionLeft > 0
                                      ? 'bg-slate-200 text-slate-600 cursor-not-allowed'
                                      : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm'
                                  }`}
                                >
                                  <Timer className="w-4 h-4" />
                                  <span>
                                    {reflectionLeft > 0
                                      ? `Đọc kỹ giải thích... (mở sau ${reflectionLeft}s)`
                                      : 'Tôi đã hiểu lỗi — Làm câu kiểm tra khác →'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ),
                });

                return secs;
              })()}
            />
          </LucianSelectionTooltip>

          {/* Sticky Mobile Primary CTA */}
          <div className="sticky bottom-0 z-20 bg-white/95 backdrop-blur-sm border-t border-slate-200 -mx-4 px-4 py-3 sm:mx-0 sm:rounded-2xl sm:border-2 sm:p-4 flex justify-end">
            <button
              type="button"
              disabled={!allConstructsMastered}
              onClick={() => {
                setUnlockedMaxStage((prev) => (prev < 2 ? 2 : prev));
                setStage(2);
              }}
              className={`w-full sm:w-auto min-h-[52px] inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-base font-bold transition-all ${
                allConstructsMastered
                  ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm'
                  : 'bg-slate-200 text-slate-600 cursor-not-allowed'
              }`}
            >
              <span>Đã làm chủ bài học — Bắt đầu luyện tập Chặng 2</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      ) : null}

      {/* ===================== STAGE 2: INLINE CHOICES & CHUNK ORDERING ===================== */}
      {stage === 2 ? (
        <div className="space-y-6">
          {inlineChoices.length > 0 ? (
            <div className="bg-white border-2 border-slate-200 rounded-2xl p-5 md:p-7 space-y-5 shadow-xs">
              <h3 className="text-lg md:text-xl font-extrabold text-slate-900">
                Phần A · Chọn mảnh ghép đúng cho câu ({inlineChoices.length} câu)
              </h3>
              <div className="space-y-4">
                {inlineChoices.map((item, idx) => {
                  const chosen = inlineSelected[item.id];
                  const isCorrect = chosen === item.correct_option;
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border-2 border-slate-200 p-4 md:p-5 space-y-3.5 bg-slate-50/50"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="text-base md:text-lg font-semibold text-slate-900 leading-relaxed min-w-0 flex-1">
                          <span className="font-extrabold text-indigo-700 mr-2">#{idx + 1}</span>
                          {item.prompt_before ? <span>{item.prompt_before} </span> : null}
                          <span className="inline-block min-w-[110px] px-3 py-1 rounded-lg border-2 border-dashed border-indigo-400 bg-white text-indigo-800 font-bold text-center">
                            {chosen || '_______'}
                          </span>
                          {item.prompt_after ? <span> {item.prompt_after}</span> : null}
                        </div>
                        <LucianQuestionFeedbackButton
                          moduleType="structure_clinic"
                          containerId={clinic.id}
                          containerTitle={clinic.title}
                          itemId={item.id}
                          itemLabel={`Chặng 2 · Lắp mảnh ghép #${idx + 1}`}
                          studentId={student.id}
                          studentName={student.name}
                          isPreviewMode={isPreviewMode}
                          compact
                          contextSnapshot={{
                            question_text: `${item.prompt_before} [___] ${item.prompt_after}`,
                            student_answer: chosen ?? null,
                            system_correct_answer: item.correct_option,
                          }}
                        />
                      </div>

                      <div className="flex flex-wrap gap-2.5">
                        {item.options.map((opt) => {
                          const active = chosen === opt;
                          const right = active && opt === item.correct_option;
                          const wrong = active && opt !== item.correct_option;
                          return (
                            <button
                              key={`${item.id}-${opt}`}
                              type="button"
                              onClick={() =>
                                setInlineSelected((prev) => ({ ...prev, [item.id]: opt }))
                              }
                              className={`min-h-[48px] px-4 py-3 rounded-xl border-2 text-base font-semibold transition-all text-left ${
                                right
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : wrong
                                    ? 'bg-rose-600 text-white border-rose-600'
                                    : 'bg-white text-slate-900 border-slate-300 hover:border-indigo-400'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>

                      {chosen ? (
                        <div
                          className={`text-base leading-relaxed rounded-xl p-4 border-2 ${
                            isCorrect
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                              : 'bg-amber-50 border-amber-300 text-amber-950'
                          }`}
                        >
                          {isCorrect ? '✅ Chính xác! ' : '💡 Chưa khớp công thức — '}
                          {item.explanation_vi}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {chunkOrderings.length > 0 ? (
            <div className="bg-white border-2 border-slate-200 rounded-2xl p-5 md:p-7 space-y-5 shadow-xs">
              <h3 className="text-lg md:text-xl font-extrabold text-slate-900">
                Phần B · Bấm sắp xếp cụm từ thành câu hoàn chỉnh ({chunkOrderings.length} câu)
              </h3>
              <div className="space-y-5">
                {chunkOrderings.map((item, idx) => {
                  const pool = shuffledPools[item.id] ?? item.chunks;
                  const picked = chunkPickedIndices[item.id] ?? [];
                  const builtSentence = picked.map((pIdx) => pool[pIdx]).join(' ').trim();
                  const isExact =
                    builtSentence.replace(/[.!?]+$/, '').toLowerCase() ===
                    item.correct_sentence.replace(/[.!?]+$/, '').toLowerCase();
                  const checked = chunkChecked[item.id];

                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border-2 border-slate-200 p-4 md:p-5 space-y-4 bg-slate-50/50"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="text-base md:text-[17px] font-bold text-slate-900 leading-relaxed min-w-0 flex-1">
                          #{idx + 1} · {item.instruction_vi}
                        </div>
                        <LucianQuestionFeedbackButton
                          moduleType="structure_clinic"
                          containerId={clinic.id}
                          containerTitle={clinic.title}
                          itemId={item.id}
                          itemLabel={`Chặng 2 · Sắp xếp câu #${idx + 1}`}
                          studentId={student.id}
                          studentName={student.name}
                          isPreviewMode={isPreviewMode}
                          compact
                          contextSnapshot={{
                            question_text: item.instruction_vi,
                            student_answer: builtSentence || null,
                            system_correct_answer: item.correct_sentence,
                          }}
                        />
                      </div>

                      {/* Target sentence tray */}
                      <div className="min-h-[64px] p-3.5 rounded-xl bg-white border-2 border-dashed border-slate-300 flex flex-wrap gap-2 items-center">
                        {picked.length === 0 ? (
                          <span className="text-base text-slate-500">
                            Bấm các mảnh bên dưới theo đúng thứ tự câu...
                          </span>
                        ) : (
                          picked.map((poolIdx, pos) => (
                            <button
                              key={`${item.id}-picked-${pos}`}
                              type="button"
                              onClick={() => {
                                setChunkChecked((prev) => ({ ...prev, [item.id]: false }));
                                setChunkPickedIndices((prev) => ({
                                  ...prev,
                                  [item.id]: (prev[item.id] ?? []).filter((_, i) => i !== pos),
                                }));
                              }}
                              className="min-h-[48px] px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-base font-semibold hover:bg-indigo-700"
                            >
                              {pool[poolIdx]}
                            </button>
                          ))
                        )}
                      </div>

                      {/* Available chips pool */}
                      <div className="flex flex-wrap gap-2">
                        {pool.map((chunkText, poolIdx) => {
                          const used = picked.includes(poolIdx);
                          return (
                            <button
                              key={`${item.id}-pool-${poolIdx}`}
                              type="button"
                              disabled={used}
                              onClick={() => {
                                setChunkChecked((prev) => ({ ...prev, [item.id]: false }));
                                setChunkPickedIndices((prev) => ({
                                  ...prev,
                                  [item.id]: [...(prev[item.id] ?? []), poolIdx],
                                }));
                              }}
                              className={`min-h-[48px] px-4 py-2.5 rounded-xl border-2 text-base font-semibold transition-all ${
                                used
                                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-default'
                                  : 'bg-white text-slate-900 border-slate-300 hover:border-indigo-500 hover:bg-indigo-50'
                              }`}
                            >
                              {chunkText}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            setChunkChecked((prev) => ({ ...prev, [item.id]: true }))
                          }
                          disabled={picked.length === 0}
                          className="min-h-[48px] px-5 py-2.5 rounded-xl bg-slate-900 text-white text-base font-bold hover:bg-slate-800 disabled:opacity-40"
                        >
                          Kiểm tra thứ tự
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setChunkPickedIndices((prev) => ({ ...prev, [item.id]: [] }));
                            setChunkChecked((prev) => ({ ...prev, [item.id]: false }));
                          }}
                          className="min-h-[48px] px-4 py-2.5 rounded-xl bg-white border-2 border-slate-300 text-base font-bold text-slate-800 hover:bg-slate-100"
                        >
                          Xếp lại
                        </button>
                      </div>

                      {checked ? (
                        <div
                          className={`text-base leading-relaxed rounded-xl p-4 border-2 ${
                            isExact
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                              : 'bg-amber-50 border-amber-300 text-amber-950'
                          }`}
                        >
                          {isExact
                            ? `✅ Chuẩn xác! ${item.explanation_vi}`
                            : `💡 Chưa đúng thứ tự chuẩn rồi. Gợi ý: bắt đầu câu theo công thức đã học nhé! (${item.explanation_vi})`}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="sticky bottom-0 z-20 bg-white/95 backdrop-blur-sm border-t border-slate-200 -mx-4 px-4 py-3 sm:mx-0 sm:rounded-2xl sm:border-2 sm:p-4 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStage(1)}
              className="min-h-[48px] px-5 py-3 rounded-xl bg-white border-2 border-slate-300 text-base font-bold text-slate-800 hover:bg-slate-50"
            >
              ← Xem lại Chặng 1
            </button>
            <button
              type="button"
              onClick={() => {
                setUnlockedMaxStage((prev) => (prev < 3 ? 3 : prev));
                setStage(3);
              }}
              className="min-h-[50px] inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-base font-bold"
            >
              <span>Sang Chặng 3 · Bác sĩ Bắt bệnh câu sai</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      ) : null}

      {/* ===================== STAGE 3: ERROR DOCTOR ===================== */}
      {stage === 3 ? (
        <div className="space-y-6">
          <Stage3ErrorDoctor
            clinicId={clinic.id}
            errorFixes={errorFixes}
            trapRules={clinic.trap_rules}
            errorFixTexts={errorFixTexts}
            errorFixResults={errorFixResults}
            onChangeFixText={(itemId, value) =>
              setErrorFixTexts((prev) => ({ ...prev, [itemId]: value }))
            }
            onUpdateResult={(itemId, result) =>
              setErrorFixResults((prev) => ({ ...prev, [itemId]: result }))
            }
            onRecordKeystroke={() => {
              lastKeystrokeAtRef.current = Date.now();
            }}
            onBlockedPasteOrDrop={handleBlockedPasteOrDrop}
            renderItemFeedbackButton={(ef, idx, typedVal) => (
              <LucianQuestionFeedbackButton
                moduleType="structure_clinic"
                containerId={clinic.id}
                containerTitle={clinic.title}
                itemId={ef.id}
                itemLabel={`Chặng 3 · Câu bệnh #${idx + 1}`}
                studentId={student.id}
                studentName={student.name}
                isPreviewMode={isPreviewMode}
                compact
                contextSnapshot={{
                  question_text: ef.marked_sentence || ef.wrong_sentence,
                  student_answer: typedVal || null,
                  system_correct_answer: ef.reference_answers?.[0] ?? null,
                }}
              />
            )}
          />

          <div className="sticky bottom-0 z-20 bg-white/95 backdrop-blur-sm border-t border-slate-200 -mx-4 px-4 py-3 sm:mx-0 sm:rounded-2xl sm:border-2 sm:p-4 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStage(2)}
              className="min-h-[48px] px-5 py-3 rounded-xl bg-white border-2 border-slate-300 text-base font-bold text-slate-800 hover:bg-slate-50"
            >
              ← Quay lại Chặng 2
            </button>
            <button
              type="button"
              onClick={() => {
                setUnlockedMaxStage(4);
                setStage(4);
              }}
              className="min-h-[50px] inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-base font-bold"
            >
              <span>Sang Chặng 4 · Viết câu thực chiến</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      ) : null}

      {/* ===================== STAGE 4: ACADEMIC SENTENCE COMPOSER ===================== */}
      {stage === 4 ? (
        <div className="space-y-6">
          <Stage4SentenceComposer
            targetStructure={clinic.target_structure}
            prompts={productionPrompts}
            trapRules={clinic.trap_rules}
            sentences={sentences}
            trapResults={trapResults}
            failedCheckCounts={failedCheckCounts}
            revealedHintsByPrompt={revealedHintsByPrompt}
            onRevealScaffoldHint={(promptId, phraseEn) => {
              setRevealedHintsByPrompt((prev) => {
                const cur = prev[promptId] ?? [];
                if (cur.includes(phraseEn)) return prev;
                return { ...prev, [promptId]: [...cur, phraseEn] };
              });
            }}
            onChangeSentence={(promptId, value) => {
              setSentences((prev) => ({
                ...prev,
                [promptId]: value,
              }));
            }}
            onCheckPrompt={(promptId) => {
              void handleCheckProductionPrompt(promptId);
            }}
            onRecordKeystroke={() => {
              lastKeystrokeAtRef.current = Date.now();
            }}
            onBlockedPasteOrDrop={handleBlockedPasteOrDrop}
            renderPromptFeedbackButton={(promptObj, idx, currentSentence) => (
              <LucianQuestionFeedbackButton
                moduleType="structure_clinic"
                containerId={clinic.id}
                containerTitle={clinic.title}
                itemId={promptObj.id}
                itemLabel={`Chặng 4 · Câu #${idx + 1} (${promptObj.topic_label})`}
                studentId={student.id}
                studentName={student.name}
                isPreviewMode={isPreviewMode}
                compact
                contextSnapshot={{
                  question_text: promptObj.context_vi,
                  student_answer: currentSentence || null,
                }}
              />
            )}
          />

          <div className="sticky bottom-0 z-20 bg-white/95 backdrop-blur-sm border-t border-[var(--ux-line)] -mx-4 px-4 py-3 sm:mx-0 sm:rounded-2xl sm:border sm:p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <button
              type="button"
              onClick={() => setStage(3)}
              className="min-h-[48px] px-5 py-3 rounded-xl bg-white border border-[var(--ux-line)] text-base font-bold text-[var(--ux-ink)] hover:bg-[var(--ux-page)] transition-colors"
            >
              ← Quay lại Chặng 3
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmitClinic()}
              className="min-h-[52px] inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[var(--ux-mint)] hover:brightness-105 text-white text-base font-bold shadow-sm disabled:opacity-50 transition-all"
            >
              <Send className="w-5 h-5" />
              <span>
                {submitting
                  ? 'Đang gửi bài...'
                  : 'Nộp Phiếu Cấu trúc cho Giáo viên'}
              </span>
            </button>
          </div>
        </div>
      ) : null}
        </div>

        {/* ===================== RIGHT STICKY COMPANION COLUMN (4 COLS) ===================== */}
        <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-5">
          {/* Card 1: Teacher Personal Coaching Note (Desktop Sidebar) */}
          {resolvedPersonalNote ? (
            <div className="hidden lg:block bg-[#FFFDF7] border border-amber-200/90 rounded-2xl p-5 shadow-2xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0">
                  <GraduationCap className="w-4.5 h-4.5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
                    Lời nhắn từ Thầy/Cô
                  </div>
                  <div className="text-xs font-medium text-amber-800/80">
                    Định hướng trọng tâm phiên học
                  </div>
                </div>
              </div>
              <p className="text-[15px] leading-relaxed text-[var(--ux-ink)] font-medium">
                {resolvedPersonalNote}
              </p>
            </div>
          ) : null}

          {/* Card 2: Quick Formula Reference (Visible on Desktop during Stages 2, 3, 4) */}
          {stage >= 2 ? (
            <div className="hidden lg:block bg-[var(--ux-surface)] border border-[var(--ux-line)] rounded-2xl p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--ux-line)] pb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-[var(--ux-accent)]/10 text-[var(--ux-accent)] border border-[var(--ux-accent)]/20 inline-flex items-center justify-center shrink-0">
                    <BookOpen className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h4 className="text-sm font-extrabold text-[var(--ux-ink)]">
                      Sổ tay Công thức Nhanh
                    </h4>
                    <p className="text-xs text-[var(--ux-ink-2)]">
                      Tra cứu trực tiếp khi viết câu
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="text-xs font-extrabold text-[var(--ux-accent)] hover:underline shrink-0"
                >
                  Soi lỗi X-Ray →
                </button>
              </div>

              <div className="space-y-3">
                {clinic.theory_guide.formulas.map((f, fIdx) => (
                  <div
                    key={`rail-f-${f.id}`}
                    className="rounded-xl bg-[var(--ux-page)]/75 border border-[var(--ux-line)] p-3 space-y-1.5"
                  >
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--ux-accent)]">
                      {f.label || `Mẫu ${fIdx + 1}`}
                    </div>
                    <div className="text-[13.5px] font-bold text-[var(--ux-ink)] leading-relaxed">
                      <SyntaxTokenText text={f.formula_pattern} mode="formula" />
                    </div>
                    {f.good_example_en ? (
                      <div className="text-xs text-[var(--ux-ink-2)] leading-snug pt-0.5 border-t border-[var(--ux-line)]/70">
                        <span className="font-semibold text-[#0B7352]">VD: </span>
                        {f.good_example_en}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>

              {clinic.trap_rules.forbidden_words_or_phrases.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-[var(--ux-line)]">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--ux-danger)]">
                    Cụm tuyệt đối tránh ghép cùng
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {clinic.trap_rules.forbidden_words_or_phrases.map((fb, idx) => (
                      <span
                        key={`rail-fb-${idx}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFF1F2] text-[#BE123C] border border-rose-200 text-xs font-bold"
                      >
                        <X className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>{fb.pattern}</span>
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Card 3: Session Progress Summary */}
          <div className="bg-[var(--ux-surface)] border border-[var(--ux-line)] rounded-2xl p-5 shadow-2xs space-y-3.5">
            <div className="flex items-center gap-2 border-b border-[var(--ux-line)] pb-3">
              <span className="w-8 h-8 rounded-xl bg-[#EAF8F2] text-[#0B7352] border border-[#119C72]/25 inline-flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" aria-hidden="true" />
              </span>
              <div>
                <h4 className="text-sm font-extrabold text-[var(--ux-ink)]">
                  Tiến độ Phiên học
                </h4>
                <p className="text-xs text-[var(--ux-ink-2)]">
                  4 chặng chinh phục cấu trúc
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {(
                [
                  {
                    num: 1 as ClinicStage,
                    title: 'Chặng 1 · Giải mã & Kiểm định',
                    metric: `${masteredConstructsCount}/${gateState.constructOrder.length || 1} khía cạnh`,
                    done: allConstructsMastered,
                  },
                  {
                    num: 2 as ClinicStage,
                    title: 'Chặng 2 · Lắp khung câu',
                    metric: `${stage2DoneCount}/${stage2TotalCount || 1} bài`,
                    done: stage2TotalCount > 0 && stage2DoneCount >= stage2TotalCount,
                  },
                  {
                    num: 3 as ClinicStage,
                    title: 'Chặng 3 · Bác sĩ Bắt bệnh',
                    metric: `${stage3DoneCount}/${errorFixes.length} câu`,
                    done: errorFixes.length > 0 && stage3DoneCount >= errorFixes.length,
                  },
                  {
                    num: 4 as ClinicStage,
                    title: 'Chặng 4 · Viết câu thực chiến',
                    metric: `${stage4DoneCount}/${productionPrompts.length} câu`,
                    done:
                      productionPrompts.length > 0 &&
                      stage4DoneCount >= productionPrompts.length,
                  },
                ] as const
              ).map((row) => {
                const isActive = stage === row.num;
                const unlocked =
                  isPreviewMode ||
                  row.num === 1 ||
                  row.num <= unlockedMaxStage ||
                  allConstructsMastered;
                return (
                  <button
                    key={`progress-stage-${row.num}`}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => unlocked && setStage(row.num)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                      isActive
                        ? 'bg-[var(--ux-accent)]/8 border-[var(--ux-accent)] text-[var(--ux-ink)]'
                        : row.done
                          ? 'bg-[#F4FBF8] border-[#119C72]/30 text-[var(--ux-ink)] hover:border-[#119C72]'
                          : unlocked
                            ? 'bg-white border-[var(--ux-line)] text-[var(--ux-ink)] hover:border-slate-300'
                            : 'bg-slate-50/70 border-slate-200/80 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${
                          row.done
                            ? 'text-[var(--ux-mint)]'
                            : isActive
                              ? 'text-[var(--ux-accent)]'
                              : 'text-slate-300'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="text-xs sm:text-[13px] font-bold truncate">
                        {row.title}
                      </span>
                    </div>
                    <span
                      className={`text-[11px] font-extrabold tabular-nums shrink-0 px-2 py-0.5 rounded-full ${
                        row.done
                          ? 'bg-[#EAF8F2] text-[#0B7352]'
                          : isActive
                            ? 'bg-[var(--ux-accent)] text-white'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {row.metric}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      </div>

      {/* ===================== SLIDE-OVER / MOBILE BOTTOM-SHEET: FORMULA DRAWER ===================== */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-slate-900/50 backdrop-blur-[1px]">
          <div className="w-full max-h-[85vh] sm:max-h-none sm:h-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-none shadow-2xl border-t sm:border-t-0 sm:border-l border-slate-200 flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between gap-2 bg-indigo-50 rounded-t-3xl sm:rounded-none">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-indigo-700" />
                <span className="text-base sm:text-lg font-extrabold text-slate-900">
                  Sổ tay Công thức &amp; Soi lỗi X-Ray
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl hover:bg-white text-slate-700"
                aria-label="Đóng sổ tay"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 clean-scroll">
              <LinguisticEquationCard
                compact
                coreMeaningVi={clinic.theory_guide.core_meaning_vi}
                registerNoteVi={clinic.theory_guide.core_register_note_vi}
              />

              {clinic.theory_guide.formulas.map((f) => (
                <div
                  key={`drawer-${f.id}`}
                  className="rounded-2xl border border-[var(--ux-line)] bg-white p-4 space-y-2.5 text-base leading-relaxed"
                >
                  <div className="font-extrabold text-[var(--ux-accent)]">{f.label}</div>
                  <div className="rounded-xl bg-[#F8F7FC] border border-[#6A57F2]/15 px-3.5 py-2.5 text-sm sm:text-base font-bold text-[#16151B] leading-relaxed">
                    <SyntaxTokenText text={f.formula_pattern} mode="formula" />
                  </div>
                  <div className="flex items-start gap-2 text-emerald-950 font-bold text-sm sm:text-base">
                    <CheckCircle2
                      className="w-4 h-4 text-[var(--ux-mint)] shrink-0 mt-1"
                      aria-hidden="true"
                    />
                    <span>{f.good_example_en}</span>
                  </div>
                  <div className="text-sm text-slate-700 pl-6">{f.good_example_vi}</div>
                </div>
              ))}

              {clinic.theory_guide.xray_mistakes.map((x) => (
                <div
                  key={`drawer-x-${x.id}`}
                  className="rounded-2xl border border-rose-200/80 bg-[#FFF5F5] p-4 space-y-2.5 text-base leading-relaxed"
                >
                  <div className="flex items-start gap-2 text-rose-950 font-medium">
                    <XCircle
                      className="w-4 h-4 text-[var(--ux-danger)] shrink-0 mt-1"
                      aria-hidden="true"
                    />
                    <div>
                      {renderXrayInkSegments(
                        buildWrongSentenceSegments(x),
                        `drawer-wrong-${x.id}`
                      )}
                    </div>
                  </div>
                  <div className="flex items-start gap-2 text-emerald-950 font-bold">
                    <CheckCircle2
                      className="w-4 h-4 text-[var(--ux-mint)] shrink-0 mt-1"
                      aria-hidden="true"
                    />
                    <div>
                      {renderXrayInkSegments(
                        buildFixedSentenceSegments(x),
                        `drawer-fix-${x.id}`
                      )}
                    </div>
                  </div>
                  <div className="text-sm text-slate-800 pl-6">
                    <SyntaxTokenText text={x.why_wrong_vi} mode="note" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* ===================== 15s THEORY REVIEW LOCK MODAL (TRIGGERED EVERY 3rd ERROR) ===================== */}
      {theoryLockOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-[2px]">
          <div className="w-full max-w-2xl bg-white border-2 border-amber-300 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-5 bg-amber-50 border-b border-amber-200 flex items-center gap-3">
              <AlertTriangle className="w-6 h-6 text-amber-700 shrink-0" />
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Dừng lại 15 giây ôn lại Lý thuyết trọng tâm!
                </h3>
                <p className="text-sm text-amber-950 font-medium">
                  Em vừa mắc lỗi 3 lần ở Cổng Kiểm định. Hãy đọc kỹ lại công thức và ví dụ bên dưới trước khi thử câu mới nhé.
                </p>
              </div>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-4 clean-scroll text-base leading-relaxed">
              <LinguisticEquationCard
                compact
                coreMeaningVi={clinic.theory_guide.core_meaning_vi}
                registerNoteVi={clinic.theory_guide.core_register_note_vi}
              />

              {clinic.theory_guide.formulas.slice(0, 3).map((f) => (
                <div
                  key={`lock-f-${f.id}`}
                  className="rounded-xl border border-[var(--ux-line)] bg-white p-4 space-y-2"
                >
                  <div className="font-extrabold text-[var(--ux-accent)]">{f.label}</div>
                  <div className="rounded-lg bg-[#F8F7FC] border border-[#6A57F2]/15 px-3 py-2 text-sm sm:text-base font-bold text-[#16151B] leading-relaxed">
                    <SyntaxTokenText text={f.formula_pattern} mode="formula" />
                  </div>
                  <div className="flex items-start gap-2 text-emerald-900 font-semibold text-sm sm:text-base">
                    <CheckCircle2
                      className="w-4 h-4 text-[var(--ux-mint)] shrink-0 mt-1"
                      aria-hidden="true"
                    />
                    <span>{f.good_example_en}</span>
                  </div>
                </div>
              ))}

              {clinic.theory_guide.xray_mistakes.slice(0, 2).map((x) => (
                <div
                  key={`lock-x-${x.id}`}
                  className="rounded-xl border border-rose-200/80 bg-[#FFF5F5] p-4 space-y-2"
                >
                  <div className="flex items-start gap-2 text-rose-950 font-medium">
                    <XCircle
                      className="w-4 h-4 text-[var(--ux-danger)] shrink-0 mt-1"
                      aria-hidden="true"
                    />
                    <div>
                      {renderXrayInkSegments(
                        buildWrongSentenceSegments(x),
                        `lock-wrong-${x.id}`
                      )}
                    </div>
                  </div>
                  <div className="flex items-start gap-2 text-emerald-950 font-bold">
                    <CheckCircle2
                      className="w-4 h-4 text-[var(--ux-mint)] shrink-0 mt-1"
                      aria-hidden="true"
                    />
                    <div>
                      {renderXrayInkSegments(
                        buildFixedSentenceSegments(x),
                        `lock-fix-${x.id}`
                      )}
                    </div>
                  </div>
                  <div className="text-sm text-slate-800 pl-6">
                    <SyntaxTokenText text={x.why_wrong_vi} mode="note" />
                  </div>
                </div>
              ))}
            </div>

            <div className="p-4 sm:p-5 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                disabled={theoryLockLeft > 0}
                onClick={() => setTheoryLockOpen(false)}
                className={`min-h-[50px] px-6 py-3 rounded-xl text-base font-bold transition-all ${
                  theoryLockLeft > 0
                    ? 'bg-slate-200 text-slate-600 cursor-not-allowed'
                    : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm'
                }`}
              >
                {theoryLockLeft > 0
                  ? `Vui lòng đọc kỹ lý thuyết... (còn ${theoryLockLeft}s)`
                  : 'Tôi đã đọc kỹ — Quay lại trả lời tiếp →'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
