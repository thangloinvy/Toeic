import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  HelpCircle,
  Lock,
  MessageSquareHeart,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  X,
} from 'lucide-react';
import type {
  ClinicAntiCheatTelemetry,
  ClinicFormulaToken,
  StudentClinicSentenceEntry,
  StudentStructureClinicItem,
  StructureClinicSubmissionRecord,
} from '../../../types';
import { PROGRESS_STATUS_META } from '../../../types';
import { structureClinicService } from '../../../services/modules/structureClinicService';
import {
  TrapValidationResult,
  evaluateErrorFixAttempt,
  shuffleChunksDeterministically,
  validateStudentSentence,
} from '../../../utils/sentenceTrapValidator';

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

const TOKEN_STYLE: Record<ClinicFormulaToken['role'], string> = {
  anchor: 'bg-indigo-100 text-indigo-900 border-indigo-300',
  subject: 'bg-sky-100 text-sky-900 border-sky-300',
  verb: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  beneficiary: 'bg-amber-100 text-amber-900 border-amber-300',
  modifier: 'bg-violet-100 text-violet-900 border-violet-300',
  punctuation: 'bg-slate-200 text-slate-800 border-slate-300 font-mono',
};

function renderWrongSentenceWithStrike(sentence: string, highlightTrap: string): React.ReactNode {
  const trap = highlightTrap.trim();
  if (!trap) return <span className="line-through decoration-rose-500">{sentence}</span>;
  const idx = sentence.toLowerCase().indexOf(trap.toLowerCase());
  if (idx < 0) {
    return <span>{sentence}</span>;
  }
  const before = sentence.slice(0, idx);
  const match = sentence.slice(idx, idx + trap.length);
  const after = sentence.slice(idx + trap.length);
  return (
    <span>
      {before}
      <mark className="bg-rose-200/80 text-rose-950 px-1 rounded line-through decoration-2 decoration-rose-600 font-semibold">
        {match}
      </mark>
      {after}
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
    existingSub?.concept_check_passed ? 4 : 1
  );
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Stage 1: Concept check state
  const conceptQuestions = clinic.theory_guide.concept_check_questions ?? [];
  const [conceptAnswers, setConceptAnswers] = useState<Record<string, number>>(() => {
    if (!existingSub?.concept_check_passed) return {};
    const pre: Record<string, number> = {};
    for (const q of conceptQuestions) pre[q.id] = q.correct_index;
    return pre;
  });

  const allConceptCorrect = useMemo(() => {
    if (conceptQuestions.length === 0) return true;
    return conceptQuestions.every((q) => conceptAnswers[q.id] === q.correct_index);
  }, [conceptQuestions, conceptAnswers]);

  useEffect(() => {
    if (allConceptCorrect && unlockedMaxStage < 2) {
      setUnlockedMaxStage(2);
    }
  }, [allConceptCorrect, unlockedMaxStage]);

  // Stage 2: Inline choices & Chunk orderings
  const inlineChoices = clinic.practice_steps.inline_choices ?? [];
  const chunkOrderings = clinic.practice_steps.chunk_orderings ?? [];

  const [inlineSelected, setInlineSelected] = useState<Record<string, string>>(() => {
    const saved = (existingSub?.guided_answers as Record<string, unknown> | undefined)
      ?.inlineSelected;
    return saved && typeof saved === 'object' ? (saved as Record<string, string>) : {};
  });

  // For chunk ordering, track picked indices from the shuffled pool
  const shuffledPools = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const item of chunkOrderings) {
      map[item.id] = shuffleChunksDeterministically(item.chunks, `${clinic.id}:${item.id}`);
    }
    return map;
  }, [chunkOrderings, clinic.id]);

  const [chunkPickedIndices, setChunkPickedIndices] = useState<Record<string, number[]>>({});
  const [chunkChecked, setChunkChecked] = useState<Record<string, boolean>>({});

  // Stage 3: Error Doctor
  const errorFixes = clinic.practice_steps.error_fixes ?? [];
  const [errorFixTexts, setErrorFixTexts] = useState<Record<string, string>>(() => {
    const saved = (existingSub?.guided_answers as Record<string, unknown> | undefined)
      ?.errorFixTexts;
    return saved && typeof saved === 'object' ? (saved as Record<string, string>) : {};
  });
  const [errorFixResults, setErrorFixResults] = useState<
    Record<string, { passed: boolean; message_vi: string; tries: number }>
  >({});

  // Stage 4: Production Prompts + Trap Assistant + Telemetry
  const productionPrompts = clinic.practice_steps.production_prompts ?? [];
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

  // Track tab switches in stages 3-4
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

  // Typing seconds ticker while student actively types in stages 3-4
  useEffect(() => {
    if (stage < 3) return;
    const timer = window.setInterval(() => {
      if (Date.now() - lastKeystrokeAtRef.current <= 6000) {
        setTypingSeconds((s) => s + 1);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [stage]);

  const handleBlockedPasteOrDrop = (
    e: React.ClipboardEvent | React.DragEvent
  ) => {
    e.preventDefault();
    setBlockedPasteCount((c) => c + 1);
    onNotify?.(
      'Hệ thống đã khóa Paste/Kéo thả để em tự gõ câu giúp nhớ sâu cấu trúc nhé!',
      'info'
    );
  };

  // Compute Guided Score (Stage 2 + Stage 3)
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
    } else if (prevResult && !prevResult.isValid) {
      // Student just self-fixed after a prior trap warning!
      setSelfFixedCounts((prev) => ({
        ...prev,
        [promptId]: (prev[promptId] ?? 0) + 1,
      }));
    }
    return res;
  };

  const handleSubmitClinic = async () => {
    if (!allConceptCorrect) {
      onNotify?.('Em cần trả lời đúng phần Kiểm tra nhanh ở Chặng 1 trước.', 'error');
      setStage(1);
      return;
    }

    // Run local validator across all production prompts before allowing submit
    const sentenceEntries: StudentClinicSentenceEntry[] = [];
    let hasInvalidPrompt = false;

    for (const promptObj of productionPrompts) {
      const text = (sentences[promptObj.id] ?? '').trim();
      const prevRes = trapResults[promptObj.id];
      const res = validateStudentSentence(text, clinic.trap_rules, {
        extraMustIncludeAny: promptObj.must_include_any,
      });
      setTrapResults((prev) => ({ ...prev, [promptObj.id]: res }));

      let warnCount = trapWarningCounts[promptObj.id] ?? 0;
      let fixedCount = selfFixedCounts[promptObj.id] ?? 0;

      if (!res.isValid) {
        hasInvalidPrompt = true;
        warnCount += 1;
        setTrapWarningCounts((prev) => ({ ...prev, [promptObj.id]: warnCount }));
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
      });
    }

    if (hasInvalidPrompt) {
      onNotify?.(
        'Một số câu tự đặt còn vướng bẫy cấu trúc (khung vàng/đỏ). Em hãy chỉnh sửa theo gợi ý của Trợ giảng nhé!',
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
          conceptCheckPassed: allConceptCorrect,
          guidedAnswers: {
            inlineSelected,
            errorFixTexts,
            chunkPickedIndices,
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
          ? 'Đã mô phỏng nộp Phiếu Cấu trúc (Chế độ Xem thử Zero-Write).'
          : 'Tuyệt vời! Em đã hoàn thành 4 chặng và gửi bài cho Giáo viên!',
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

  const stagesMeta: Array<{ num: ClinicStage; label: string; short: string }> = [
    { num: 1, label: 'Chặng 1 · Giải mã & X-Ray', short: '1. Giải mã' },
    { num: 2, label: 'Chặng 2 · Lắp khung câu', short: '2. Lắp khung' },
    { num: 3, label: 'Chặng 3 · Bác sĩ Bắt bệnh', short: '3. Sửa lỗi' },
    { num: 4, label: 'Chặng 4 · Tự đặt câu', short: '4. Thực chiến' },
  ];

  const subStatusMeta = existingSub
    ? PROGRESS_STATUS_META[existingSub.workflow_status]
    : null;

  return (
    <div className="space-y-4 relative">
      {/* Top Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Quay lại</span>
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 text-[11px] font-bold">
                  <Stethoscope className="w-3 h-3" />
                  <span>Phòng khám Cấu trúc</span>
                </span>
                <span className="text-[11px] font-semibold text-slate-500">
                  {clinic.cefr_or_band}
                </span>
                {subStatusMeta ? (
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${subStatusMeta.badgeClass}`}
                  >
                    {subStatusMeta.label}
                  </span>
                ) : null}
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate mt-0.5">
                {clinic.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {stage >= 2 ? (
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 text-xs font-bold shadow-xs"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Xem lại Công thức &amp; Ví dụ</span>
              </button>
            ) : null}
            {isPreviewMode ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">
                <Eye className="w-3.5 h-3.5" /> Xem thử
              </span>
            ) : null}
          </div>
        </div>

        {/* 4-Stage Stepper */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
          {stagesMeta.map((st) => {
            const unlocked = st.num === 1 || st.num <= unlockedMaxStage || allConceptCorrect;
            const active = stage === st.num;
            return (
              <button
                key={st.num}
                type="button"
                disabled={!unlocked}
                onClick={() => {
                  if (unlocked) setStage(st.num);
                }}
                className={`min-h-[40px] px-3 py-2 rounded-xl text-left border text-xs font-bold transition-all flex items-center justify-between gap-1.5 ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : unlocked
                      ? 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50/50'
                      : 'bg-slate-100/80 text-slate-400 border-slate-200 cursor-not-allowed'
                }`}
              >
                <span className="truncate">{st.label}</span>
                {!unlocked ? <Lock className="w-3 h-3 shrink-0" /> : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Teacher Personal Note + Graded Feedback */}
      {clinic.teacher_personal_note ? (
        <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-amber-950">
          <MessageSquareHeart className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Lời nhắn từ Giáo viên: </span>
            <span>{clinic.teacher_personal_note}</span>
          </div>
        </div>
      ) : null}

      {existingSub &&
      (existingSub.workflow_status === 'needs_redo' ||
        existingSub.workflow_status === 'completed') &&
      (existingSub.teacher_feedback ||
        (existingSub.sentence_corrections?.length ?? 0) > 0) ? (
        <div
          className={`rounded-2xl p-4 border space-y-2.5 ${
            existingSub.workflow_status === 'needs_redo'
              ? 'bg-rose-50 border-rose-300 text-rose-950'
              : 'bg-emerald-50 border-emerald-200 text-emerald-950'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-extrabold">
            {existingSub.workflow_status === 'needs_redo' ? (
              <>
                <RotateCcw className="w-4 h-4 text-rose-600" />
                <span>Giáo viên yêu cầu chỉnh sửa lại Chặng 4 (Cần sửa Redo)</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Nhận xét của Giáo viên cho bài nộp này</span>
              </>
            )}
          </div>
          {existingSub.teacher_feedback ? (
            <p className="text-xs leading-relaxed">{existingSub.teacher_feedback}</p>
          ) : null}
          {existingSub.sentence_corrections &&
          existingSub.sentence_corrections.length > 0 ? (
            <div className="space-y-1.5 pt-1">
              {existingSub.sentence_corrections.map((corr, i) => (
                <div
                  key={`${corr.prompt_id}-${i}`}
                  className="bg-white/90 border border-slate-200 rounded-xl p-2.5 text-xs space-y-1 text-slate-800"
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
                    <div className="text-emerald-800 font-semibold">
                      Câu gợi ý nâng cấp: {corr.upgraded_sentence}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* ===================== STAGE 1: THEORY + X-RAY + CONCEPT CHECK ===================== */}
      {stage === 1 ? (
        <div className="space-y-4">
          {/* Core Equation Box */}
          <div className="bg-linear-to-br from-indigo-50 via-white to-teal-50 border border-indigo-200 rounded-2xl p-4 sm:p-5 space-y-2 shadow-xs">
            <div className="text-[11px] font-extrabold uppercase tracking-wide text-indigo-700">
              Phương trình Nghĩa Cốt Lõi
            </div>
            <div className="text-sm sm:text-base font-extrabold text-slate-900 leading-relaxed">
              {clinic.theory_guide.core_meaning_vi}
            </div>
            {clinic.theory_guide.core_register_note_vi ? (
              <div className="text-xs text-slate-700 bg-white/80 border border-indigo-100 rounded-xl p-3">
                💡 <b>Ghi nhớ bản chất:</b> {clinic.theory_guide.core_register_note_vi}
              </div>
            ) : null}
          </div>

          {/* Formulas */}
          <div className="space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              <span>Công thức tách mảnh trực quan (Đừng dịch từng chữ!)</span>
            </h3>
            <div className="grid grid-cols-1 gap-3">
              {clinic.theory_guide.formulas.map((f) => (
                <div
                  key={f.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 shadow-2xs"
                >
                  <div className="text-xs font-extrabold text-indigo-700">{f.label}</div>
                  {f.tokens && f.tokens.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {f.tokens.map((tok, idx) => (
                        <span
                          key={`${f.id}-tok-${idx}`}
                          className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${
                            TOKEN_STYLE[tok.role] ?? TOKEN_STYLE.anchor
                          }`}
                        >
                          {tok.text}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono text-xs font-bold text-slate-800">
                      {f.formula_pattern}
                    </div>
                  )}
                  <p className="text-xs text-slate-600">{f.usage_note_vi}</p>
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3 space-y-0.5">
                    <div className="text-xs font-bold text-emerald-950">
                      ✅ {f.good_example_en}
                    </div>
                    <div className="text-[11px] text-emerald-800">→ {f.good_example_vi}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* X-Ray Mistakes */}
          {clinic.theory_guide.xray_mistakes.length > 0 ? (
            <div className="space-y-3">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-rose-600" />
                <span>Soi lỗi X-Ray: Vì sao viết sai &amp; Cách chữa dứt điểm</span>
              </h3>
              <div className="space-y-3">
                {clinic.theory_guide.xray_mistakes.map((x) => (
                  <div
                    key={x.id}
                    className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 shadow-2xs"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="rounded-xl bg-rose-50/80 border border-rose-200 p-3 space-y-1">
                        <div className="text-[11px] font-extrabold text-rose-700">
                          ❌ Câu dễ mắc bẫy
                        </div>
                        <div className="text-xs sm:text-sm text-rose-950 font-medium">
                          {renderWrongSentenceWithStrike(
                            x.wrong_sentence,
                            x.highlight_trap
                          )}
                        </div>
                      </div>
                      <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-3 space-y-1">
                        <div className="text-[11px] font-extrabold text-emerald-700">
                          ✅ Sửa chuẩn tự nhiên
                        </div>
                        <div className="text-xs sm:text-sm text-emerald-950 font-bold">
                          {x.fixed_sentence}
                        </div>
                        {x.alternative_fixed_sentence ? (
                          <div className="text-[11px] text-emerald-800 pt-1 border-t border-emerald-200/70">
                            <b>Cách 2:</b> {x.alternative_fixed_sentence}
                          </div>
                        ) : null}
                      </div>
                    </div>
                    <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                      <b>Giải phẫu lỗi:</b> {x.why_wrong_vi}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Concept Check Gate */}
          <div className="bg-white border-2 border-indigo-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-extrabold text-slate-900">
                  Kiểm tra nhanh 15 giây trước khi luyện tập (Bắt buộc đúng để mở khóa)
                </h3>
              </div>
              {allConceptCorrect ? (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                  Đã hiểu bài!
                </span>
              ) : null}
            </div>

            <div className="space-y-4">
              {conceptQuestions.map((q, qIdx) => {
                const picked = conceptAnswers[q.id];
                const isCorrect = picked === q.correct_index;
                return (
                  <div
                    key={q.id}
                    className="rounded-xl border border-slate-200 p-3.5 space-y-2.5 bg-slate-50/40"
                  >
                    <div className="text-xs sm:text-sm font-bold text-slate-900">
                      Câu {qIdx + 1}: {q.question_vi}
                    </div>
                    <div className="space-y-1.5">
                      {q.options.map((opt, oIdx) => {
                        const chosen = picked === oIdx;
                        const optCorrect = chosen && isCorrect;
                        const optWrong = chosen && !isCorrect;
                        return (
                          <button
                            key={`${q.id}-opt-${oIdx}`}
                            type="button"
                            onClick={() =>
                              setConceptAnswers((prev) => ({ ...prev, [q.id]: oIdx }))
                            }
                            className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs font-medium transition-all min-h-[40px] ${
                              optCorrect
                                ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-bold'
                                : optWrong
                                  ? 'bg-rose-50 border-rose-300 text-rose-900'
                                  : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-300'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {picked !== undefined ? (
                      <div
                        className={`text-xs rounded-lg p-2.5 border ${
                          isCorrect
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                      >
                        {isCorrect
                          ? `✅ ${q.explanation_vi}`
                          : '💡 Chưa chính xác rồi — em đọc kỹ lại phần Soi lỗi X-Ray ngay phía trên và chọn lại nhé!'}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                disabled={!allConceptCorrect}
                onClick={() => {
                  setUnlockedMaxStage((prev) => (prev < 2 ? 2 : prev));
                  setStage(2);
                }}
                className={`min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  allConceptCorrect
                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm'
                    : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                }`}
              >
                <span>Đã hiểu bài — Bắt đầu luyện tập</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* ===================== STAGE 2: INLINE CHOICES & CHUNK ORDERING ===================== */}
      {stage === 2 ? (
        <div className="space-y-4">
          {inlineChoices.length > 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
              <h3 className="text-sm font-extrabold text-slate-900">
                Phần A · Chọn mảnh ghép đúng cho câu ({inlineChoices.length} câu)
              </h3>
              <div className="space-y-3">
                {inlineChoices.map((item, idx) => {
                  const chosen = inlineSelected[item.id];
                  const isCorrect = chosen === item.correct_option;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 p-3.5 space-y-2.5 bg-slate-50/40"
                    >
                      <div className="text-xs sm:text-sm font-semibold text-slate-900 leading-relaxed">
                        <span className="font-bold text-indigo-700 mr-1.5">#{idx + 1}</span>
                        {item.prompt_before ? <span>{item.prompt_before} </span> : null}
                        <span className="inline-block min-w-[90px] px-2 py-0.5 rounded-md border border-dashed border-indigo-400 bg-white text-indigo-700 font-bold text-center">
                          {chosen || '_______'}
                        </span>
                        {item.prompt_after ? <span> {item.prompt_after}</span> : null}
                      </div>

                      <div className="flex flex-wrap gap-2">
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
                              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all ${
                                right
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : wrong
                                    ? 'bg-rose-600 text-white border-rose-600'
                                    : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>

                      {chosen ? (
                        <div
                          className={`text-xs rounded-lg p-2.5 border ${
                            isCorrect
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                              : 'bg-amber-50 border-amber-200 text-amber-900'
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
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
              <h3 className="text-sm font-extrabold text-slate-900">
                Phần B · Bấm sắp xếp cụm từ thành câu hoàn chỉnh ({chunkOrderings.length} câu)
              </h3>
              <div className="space-y-4">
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
                      className="rounded-xl border border-slate-200 p-3.5 space-y-3 bg-slate-50/40"
                    >
                      <div className="text-xs font-bold text-slate-800">
                        #{idx + 1} · {item.instruction_vi}
                      </div>

                      {/* Target sentence tray */}
                      <div className="min-h-[52px] p-2.5 rounded-xl bg-white border-2 border-dashed border-slate-300 flex flex-wrap gap-1.5 items-center">
                        {picked.length === 0 ? (
                          <span className="text-xs text-slate-400">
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
                              className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                            >
                              {pool[poolIdx]}
                            </button>
                          ))
                        )}
                      </div>

                      {/* Available chips pool */}
                      <div className="flex flex-wrap gap-1.5">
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
                              className={`min-h-[36px] px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-all ${
                                used
                                  ? 'bg-slate-100 text-slate-300 border-slate-200 cursor-default'
                                  : 'bg-white text-slate-800 border-slate-300 hover:border-indigo-400 hover:bg-indigo-50'
                              }`}
                            >
                              {chunkText}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setChunkChecked((prev) => ({ ...prev, [item.id]: true }))
                          }
                          disabled={picked.length === 0}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-40"
                        >
                          Kiểm tra thứ tự
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setChunkPickedIndices((prev) => ({ ...prev, [item.id]: [] }));
                            setChunkChecked((prev) => ({ ...prev, [item.id]: false }));
                          }}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                        >
                          Xếp lại
                        </button>
                      </div>

                      {checked ? (
                        <div
                          className={`text-xs rounded-lg p-2.5 border ${
                            isExact
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                              : 'bg-amber-50 border-amber-200 text-amber-900'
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

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setStage(1)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              ← Xem lại Chặng 1
            </button>
            <button
              type="button"
              onClick={() => {
                setUnlockedMaxStage((prev) => (prev < 3 ? 3 : prev));
                setStage(3);
              }}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold"
            >
              <span>Sang Chặng 3 · Bác sĩ Bắt bệnh câu sai</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : null}

      {/* ===================== STAGE 3: ERROR DOCTOR ===================== */}
      {stage === 3 ? (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Stethoscope className="w-4 h-4 text-rose-600" />
                  <span>Chặng 3 · Bác sĩ Bắt bệnh câu sai (Khóa Paste)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Đọc câu mắc lỗi, đọc gợi ý bẫy và tự gõ lại một câu tiếng Anh đúng ngữ pháp.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 text-[11px] font-bold border border-rose-200">
                <Lock className="w-3 h-3" /> Chống Paste
              </span>
            </div>

            {errorFixes.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl">
                Phiếu này không có câu sửa lỗi riêng — em chuyển thẳng sang Chặng 4 nhé!
              </div>
            ) : (
              <div className="space-y-4">
                {errorFixes.map((item, idx) => {
                  const text = errorFixTexts[item.id] ?? '';
                  const res = errorFixResults[item.id];
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-slate-50/40"
                    >
                      <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 space-y-1">
                        <div className="text-[11px] font-bold text-rose-700">
                          ❌ Câu bệnh #{idx + 1}:
                        </div>
                        <div className="text-xs sm:text-sm font-semibold text-rose-950">
                          {item.wrong_sentence}
                        </div>
                        <div className="text-[11px] text-rose-800">
                          💡 Gợi ý bắt bệnh: {item.trap_hint_vi}
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        value={text}
                        onPaste={handleBlockedPasteOrDrop}
                        onDrop={handleBlockedPasteOrDrop}
                        onChange={(e) => {
                          lastKeystrokeAtRef.current = Date.now();
                          setErrorFixTexts((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }));
                        }}
                        placeholder="Tự gõ lại câu hoàn chỉnh đã sửa vào đây..."
                        className="w-full px-3 py-2.5 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const check = evaluateErrorFixAttempt(
                              text,
                              item,
                              clinic.trap_rules
                            );
                            setErrorFixResults((prev) => ({
                              ...prev,
                              [item.id]: {
                                passed: check.passed,
                                message_vi: check.message_vi,
                                tries: (prev[item.id]?.tries ?? 0) + 1,
                              },
                            }));
                          }}
                          className="min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
                        >
                          Chẩn đoán câu sửa
                        </button>
                        {res && !res.passed && res.tries >= 2 && item.reference_answers[0] ? (
                          <span className="text-[11px] text-indigo-700 font-semibold">
                            Tham khảo mẫu: "{item.reference_answers[0]}"
                          </span>
                        ) : null}
                      </div>

                      {res ? (
                        <div
                          className={`text-xs rounded-xl p-2.5 border ${
                            res.passed
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                              : 'bg-amber-50 border-amber-200 text-amber-900'
                          }`}
                        >
                          {res.passed ? '✅ ' : '⚠️ '}
                          {res.message_vi}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setStage(2)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              ← Quay lại Chặng 2
            </button>
            <button
              type="button"
              onClick={() => {
                setUnlockedMaxStage(4);
                setStage(4);
              }}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold"
            >
              <span>Sang Chặng 4 · Tự đặt câu thực chiến</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : null}

      {/* ===================== STAGE 4: PRODUCTION WITH INSTANT TRAP COACH ===================== */}
      {stage === 4 ? (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-indigo-600" />
                  <span>Chặng 4 · Tự đặt câu thực chiến + Trợ giảng Bắt bẫy Tức thì</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Khóa cứng Paste từ bên ngoài. Hệ thống sẽ tự rà bẫy câu (lặp nghĩa, 2 động từ, bị động gượng) trước khi nộp cho Giáo viên.
                </p>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-bold text-slate-600">
                <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Khóa Paste
                </span>
                <span className="px-2.5 py-1 rounded-full bg-slate-100 tabular-nums">
                  {typingSeconds}s gõ thực
                </span>
              </div>
            </div>

            <div className="space-y-4">
              {productionPrompts.map((promptObj, idx) => {
                const text = sentences[promptObj.id] ?? '';
                const trapRes = trapResults[promptObj.id];
                const warnCount = trapWarningCounts[promptObj.id] ?? 0;
                const fixedCount = selfFixedCounts[promptObj.id] ?? 0;

                return (
                  <div
                    key={promptObj.id}
                    className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-slate-50/40"
                  >
                    <div className="space-y-1">
                      <div className="text-xs font-extrabold text-indigo-700">
                        Đề đặt câu #{idx + 1} · {promptObj.topic_label}
                      </div>
                      <p className="text-xs sm:text-sm font-semibold text-slate-900">
                        {promptObj.context_vi}
                      </p>
                      {promptObj.required_hint_en ? (
                        <p className="text-[11px] text-slate-600">
                          💡 {promptObj.required_hint_en}
                        </p>
                      ) : null}
                    </div>

                    <textarea
                      rows={3}
                      value={text}
                      onPaste={handleBlockedPasteOrDrop}
                      onDrop={handleBlockedPasteOrDrop}
                      onBlur={() => {
                        if (text.trim()) {
                          handleCheckProductionPrompt(promptObj.id);
                        }
                      }}
                      onChange={(e) => {
                        lastKeystrokeAtRef.current = Date.now();
                        const nextVal = e.target.value;
                        setSentences((prev) => ({
                          ...prev,
                          [promptObj.id]: nextVal,
                        }));
                      }}
                      placeholder={`Tự gõ 1 câu hoàn chỉnh có chứa "${clinic.target_structure}"...`}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleCheckProductionPrompt(promptObj.id)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold"
                      >
                        <Stethoscope className="w-3.5 h-3.5" />
                        <span>Kiểm tra khung câu</span>
                      </button>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        {warnCount > 0 ? (
                          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                            Nhắc bẫy: {warnCount} lần
                          </span>
                        ) : null}
                        {fixedCount > 0 ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                            Đã tự sửa: {fixedCount} lần
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {trapRes ? (
                      trapRes.isValid ? (
                        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-950 flex items-start gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <div>
                            <span className="font-bold">
                              Khung câu sạch bẫy ({trapRes.wordCount} từ)!{' '}
                            </span>
                            <span>
                              Không dính lỗi lặp nghĩa, dư động từ hay bị động gượng. Sẵn sàng gửi Giáo viên chấm ý nghĩa thực tế!
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-xl bg-amber-50 border-2 border-amber-300 p-3 space-y-1.5 text-xs text-amber-950">
                          <div className="font-extrabold flex items-center gap-1.5 text-amber-900">
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>Trợ giảng Bắt bẫy phát hiện {trapRes.issues.length} điểm cần chỉnh:</span>
                          </div>
                          <ul className="space-y-1 pl-5 list-disc">
                            {trapRes.issues.map((issue, iIdx) => (
                              <li key={`${promptObj.id}-iss-${iIdx}`}>
                                {issue.message_vi}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setStage(3)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              ← Quay lại Chặng 3
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmitClinic()}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-sm disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Đang gửi bài...'
                  : 'Nộp Phiếu Cấu trúc cho Giáo viên'}
              </span>
            </button>
          </div>
        </div>
      ) : null}

      {/* ===================== SLIDE-OVER FORMULA & EXAMPLES DRAWER ===================== */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
          <div className="w-full max-w-lg bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-indigo-50/70">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-indigo-700" />
                <span className="text-sm font-extrabold text-slate-900">
                  Sổ tay Công thức &amp; Soi lỗi X-Ray
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4 clean-scroll">
              <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3 text-xs text-slate-900">
                <div className="font-extrabold text-indigo-700 mb-1">
                  Phương trình Nghĩa
                </div>
                <div className="font-bold">{clinic.theory_guide.core_meaning_vi}</div>
              </div>

              {clinic.theory_guide.formulas.map((f) => (
                <div
                  key={`drawer-${f.id}`}
                  className="rounded-xl border border-slate-200 p-3 space-y-2 text-xs"
                >
                  <div className="font-bold text-indigo-700">{f.label}</div>
                  <div className="font-mono text-[11px] bg-slate-50 p-2 rounded-lg border border-slate-200">
                    {f.formula_pattern}
                  </div>
                  <div className="text-emerald-800 font-semibold">
                    ✅ {f.good_example_en}
                  </div>
                  <div className="text-slate-600">{f.good_example_vi}</div>
                </div>
              ))}

              {clinic.theory_guide.xray_mistakes.map((x) => (
                <div
                  key={`drawer-x-${x.id}`}
                  className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 space-y-1.5 text-xs"
                >
                  <div className="text-rose-800 line-through">❌ {x.wrong_sentence}</div>
                  <div className="text-emerald-900 font-semibold">✅ {x.fixed_sentence}</div>
                  <div className="text-slate-600">{x.why_wrong_vi}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
