import { useInstructionLanguage } from '../../shared/ExerciseInstruction';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Lightbulb,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import type {
  ClinicErrorFixItem,
  ClinicErrorOptionKey,
  ClinicTrapRules,
} from '../../../types';
import {
  buildReconstructedErrorFixSentence,
  evaluateErrorFixAttempt,
  evaluateSpotAndFixAttempt,
  isInteractiveErrorFixItem,
  resolveErrorFixParts,
} from '../../../utils/sentenceTrapValidator';
import { PedagogicalInkSpan } from '../../ui/patterns';

export interface Stage3ErrorFixResultState {
  passed: boolean;
  message_vi: string;
  tries: number;
  selectedOption?: ClinicErrorOptionKey | null;
  fixedPhrase?: string;
}

interface Stage3ErrorDoctorProps {
  clinicId: string;
  errorFixes: ClinicErrorFixItem[];
  trapRules: ClinicTrapRules;
  errorFixTexts: Record<string, string>;
  errorFixResults: Record<string, Stage3ErrorFixResultState>;
  onChangeFixText: (itemId: string, value: string) => void;
  onUpdateResult: (itemId: string, result: Stage3ErrorFixResultState) => void;
  onRecordKeystroke: () => void;
  onBlockedPasteOrDrop: (e: React.ClipboardEvent | React.DragEvent) => void;
  renderItemFeedbackButton?: (
    item: ClinicErrorFixItem,
    idx: number,
    typedValue: string
  ) => React.ReactNode;
}

export const Stage3ErrorDoctor: React.FC<Stage3ErrorDoctorProps> = ({
  clinicId,
  errorFixes,
  trapRules,
  errorFixTexts,
  errorFixResults,
  onChangeFixText,
  onUpdateResult,
  onRecordKeystroke,
  onBlockedPasteOrDrop,
  renderItemFeedbackButton,
}) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const [selectedOptions, setSelectedOptions] = useState<
    Record<string, ClinicErrorOptionKey | null>
  >(() => {
    const init: Record<string, ClinicErrorOptionKey | null> = {};
    for (const ef of errorFixes) {
      if (errorFixResults[ef.id]?.selectedOption) {
        init[ef.id] = errorFixResults[ef.id].selectedOption ?? null;
      }
    }
    return init;
  });
  const [lockedWrongMap, setLockedWrongMap] = useState<
    Record<string, ClinicErrorOptionKey[]>
  >({});
  const [confirmedRightSlotMap, setConfirmedRightSlotMap] = useState<
    Record<string, boolean>
  >(() => {
    const init: Record<string, boolean> = {};
    for (const ef of errorFixes) {
      if (
        errorFixResults[ef.id]?.passed ||
        (errorFixResults[ef.id]?.selectedOption &&
          errorFixResults[ef.id]?.selectedOption === ef.error_option)
      ) {
        init[ef.id] = true;
      }
    }
    return init;
  });
  const { lang, vi, toggle } = useInstructionLanguage();
  const [revealedHints, setRevealedHints] = useState<Record<string, boolean>>({});
  const [rightSlotWrongFixTries, setRightSlotWrongFixTries] = useState<
    Record<string, number>
  >({});

  useEffect(() => {
    setActiveIdx(0);
  }, [clinicId]);

  const safeIdx = Math.min(activeIdx, Math.max(0, errorFixes.length - 1));
  const currentItem = errorFixes[safeIdx] ?? null;

  const passedCount = useMemo(
    () => errorFixes.filter((ef) => errorFixResults[ef.id]?.passed).length,
    [errorFixes, errorFixResults]
  );

  const handleSelectOption = (item: ClinicErrorFixItem, opt: ClinicErrorOptionKey) => {
    if (errorFixResults[item.id]?.passed) return;
    if ((lockedWrongMap[item.id] ?? []).includes(opt)) return;
    if (confirmedRightSlotMap[item.id] && item.error_option && opt !== item.error_option) {
      return;
    }
    setSelectedOptions((prev) => ({ ...prev, [item.id]: opt }));
  };

  const handleSubmitSpotAndFix = (item: ClinicErrorFixItem) => {
    const selectedOpt = selectedOptions[item.id] ?? null;
    const typedText = errorFixTexts[item.id] ?? '';
    const prevTries = errorFixResults[item.id]?.tries ?? 0;

    const evalRes = evaluateSpotAndFixAttempt({
      item,
      selectedOption: selectedOpt,
      replacementText: typedText,
      rules: trapRules,
    });

    if (evalRes.status === 'wrong_option' && selectedOpt) {
      setLockedWrongMap((prev) => {
        const cur = prev[item.id] ?? [];
        return cur.includes(selectedOpt) ? prev : { ...prev, [item.id]: [...cur, selectedOpt] };
      });
      setSelectedOptions((prev) => ({ ...prev, [item.id]: null }));
    }

    if (evalRes.status === 'right_option_wrong_fix' && selectedOpt) {
      setConfirmedRightSlotMap((prev) => ({ ...prev, [item.id]: true }));
      setRightSlotWrongFixTries((prev) => ({
        ...prev,
        [item.id]: (prev[item.id] ?? 0) + 1,
      }));
    }

    if (evalRes.status === 'passed' && selectedOpt) {
      setConfirmedRightSlotMap((prev) => ({ ...prev, [item.id]: true }));
    }

    if (evalRes.revealHint) {
      setRevealedHints((prev) => ({ ...prev, [item.id]: true }));
    }

    onUpdateResult(item.id, {
      passed: evalRes.passed,
      message_vi: evalRes.message_vi,
      tries: prevTries + 1,
      selectedOption: evalRes.status === 'wrong_option' ? null : selectedOpt,
      fixedPhrase: evalRes.fixedPhrase,
    });
  };

  return (
    <div className="bg-[var(--fc-ui-surface)] border border-[var(--fc-ui-divider)] rounded-2xl p-5 md:p-7 space-y-5 shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-lg md:text-xl font-extrabold text-fc-text flex items-center gap-2">
            <Stethoscope className="w-5 h-5 text-[var(--fc-ui-error)] shrink-0" aria-hidden="true" />
            <span>Chặng 3 · Bác sĩ Bắt bệnh câu sai</span>
          </h3>
          <p className="text-base text-fc-text leading-relaxed">
            <span lang={lang}>{vi
              ? 'Chọn đúng vị trí gạch chân mắc lỗi (A, B, C hoặc D) và chỉ gõ cụm từ thay thế cho vị trí đó.'
              : 'Choose the underlined part with a mistake (A, B, C or D). Type only the replacement phrase.'}</span>
            {toggle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {errorFixes.length > 0 ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-fc-selected text-fc-pressed text-xs sm:text-sm font-bold border border-fc-selected-border tabular-nums">
              Đã chữa {passedCount}/{errorFixes.length} câu
            </span>
          ) : null}
        </div>
      </div>

      {errorFixes.length === 0 ? (
        <div className="p-6 text-center text-base text-fc-text bg-[var(--fc-ui-workspace)] rounded-xl border border-[var(--fc-ui-divider)]">
          Phiếu này không có câu sửa lỗi riêng — em chuyển thẳng sang Chặng 4 nhé!
        </div>
      ) : (
        <div className="space-y-5">
          {/* Question Stepper Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {errorFixes.map((ef, idx) => {
              const isActive = idx === safeIdx;
              const isDone = Boolean(errorFixResults[ef.id]?.passed);
              return (
                <button
                  key={ef.id}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-bold border transition-all ${
                    isActive
                      ? 'bg-[var(--fc-ui-primary)] text-white border-[var(--fc-ui-primary)] shadow-xs'
                      : isDone
                        ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-fc-success/30 hover:bg-fc-success-bg'
                        : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:border-fc-control'
                  }`}
                >
                  {isDone ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : null}
                  <span>Câu {idx + 1}</span>
                </button>
              );
            })}
          </div>

          {currentItem
            ? (() => {
                const interactive = isInteractiveErrorFixItem(currentItem);
                const res = errorFixResults[currentItem.id];
                const typed = errorFixTexts[currentItem.id] ?? '';

                if (!interactive) {
                  // Legacy fallback for custom clinics without A/B/C/D markup
                  const hintShown = Boolean(revealedHints[currentItem.id]);
                  const legacyHint = currentItem.subtle_hint_vi || currentItem.trap_hint_vi;
                  return (
                    <div className="rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] p-4 md:p-5 space-y-4">
                      <div className="rounded-xl bg-[var(--fc-study-error-bg)] border border-fc-error/30 p-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-sm font-extrabold text-fc-error">
                            Câu bệnh #{safeIdx + 1}
                          </div>
                          {renderItemFeedbackButton
                            ? renderItemFeedbackButton(currentItem, safeIdx, typed)
                            : null}
                        </div>
                        <div className="text-[18px] sm:text-[19px] font-semibold text-fc-error leading-relaxed">
                          {currentItem.wrong_sentence}
                        </div>
                      </div>

                      {legacyHint ? (
                        <div>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedHints((p) => ({
                                ...p,
                                [currentItem.id]: !p[currentItem.id],
                              }))
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-fc-pending-bg text-fc-pending border border-fc-pending/30 hover:bg-fc-pending-bg"
                          >
                            <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{hintShown ? 'Ẩn gợi ý tư duy' : 'Gợi ý tư duy'}</span>
                          </button>
                          {hintShown ? (
                            <p className="mt-2 text-sm text-fc-pending bg-fc-pending-bg/70 border border-fc-pending/30 rounded-xl p-3">
                              {legacyHint}
                            </p>
                          ) : null}
                        </div>
                      ) : null}

                      <input
                        type="text"
                        value={typed}
                        spellCheck={false}
                        autoCorrect="off"
                        autoCapitalize="off"
                        autoComplete="off"
                        onPaste={onBlockedPasteOrDrop}
                        onDrop={onBlockedPasteOrDrop}
                        onChange={(e) => {
                          onRecordKeystroke();
                          onChangeFixText(currentItem.id, e.target.value);
                        }}
                        placeholder="Gõ lại câu đã sửa vào đây..."
                        className="w-full h-12 px-4 text-base bg-white border border-[var(--fc-study-control)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-ui-primary)] text-fc-text"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            const check = evaluateErrorFixAttempt(
                              typed,
                              currentItem,
                              trapRules
                            );
                            if (!check.passed) {
                              setRevealedHints((p) => ({ ...p, [currentItem.id]: true }));
                            }
                            onUpdateResult(currentItem.id, {
                              passed: check.passed,
                              message_vi: check.message_vi,
                              tries: (res?.tries ?? 0) + 1,
                            });
                          }}
                          className="min-h-[48px] px-5 py-2.5 rounded-xl bg-fc-rail text-white text-base font-bold hover:bg-fc-rail"
                        >
                          Chẩn đoán &amp; Sửa lỗi
                        </button>
                      </div>

                      {res ? (
                        <div
                          className={`text-base leading-relaxed rounded-xl p-4 border flex items-start gap-2.5 ${
                            res.passed
                              ? 'bg-[var(--fc-study-success-bg)] border-fc-success/30 text-fc-success-ink'
                              : 'bg-fc-pending-bg border-fc-pending/30 text-fc-pending'
                          }`}
                        >
                          {res.passed ? (
                            <CheckCircle2 className="w-5 h-5 text-[var(--fc-study-success)] shrink-0 mt-0.5" />
                          ) : (
                            <AlertTriangle className="w-5 h-5 text-fc-pending shrink-0 mt-0.5" />
                          )}
                          <span>{res.message_vi}</span>
                        </div>
                      ) : null}
                    </div>
                  );
                }

                // New Interactive A/B/C/D Spot-the-Error + Short Replacement View
                const parts = resolveErrorFixParts(currentItem);
                const selectedOpt = selectedOptions[currentItem.id] ?? null;
                const lockedWrongs = lockedWrongMap[currentItem.id] ?? [];
                const confirmedRightSlot = Boolean(confirmedRightSlotMap[currentItem.id]);
                const isPassed = Boolean(res?.passed);
                const hintText = currentItem.subtle_hint_vi?.trim() || currentItem.trap_hint_vi?.trim();
                const hintVisible = Boolean(revealedHints[currentItem.id]);
                const wrongFixAttemptsOnRight = rightSlotWrongFixTries[currentItem.id] ?? 0;

                const optionEntries = parts.filter(
                  (p): p is { text: string; option: ClinicErrorOptionKey } => Boolean(p.option)
                );
                const selectedPart = optionEntries.find((o) => o.option === selectedOpt);
                const reconstructedPreview = selectedOpt
                  ? buildReconstructedErrorFixSentence(parts, selectedOpt, typed || '...')
                  : '';

                return (
                  <div className="rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] p-5 md:p-6 space-y-5">
                    {/* Top row: Câu badge + Hidden-by-default Subtle Hint toggle */}
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-fc-error-bg text-[var(--fc-ui-error)] border border-fc-error/30">
                        <span>Câu bệnh #{safeIdx + 1} / {errorFixes.length}</span>
                      </span>

                      <div className="flex flex-wrap items-center gap-2">
                        {renderItemFeedbackButton
                          ? renderItemFeedbackButton(currentItem, safeIdx, typed)
                          : null}
                        {hintText && !isPassed ? (
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedHints((prev) => ({
                              ...prev,
                              [currentItem.id]: !prev[currentItem.id],
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                            hintVisible
                              ? 'bg-fc-pending-bg text-fc-pending border-fc-pending/30'
                              : 'bg-white text-fc-pending border-fc-pending/30 hover:bg-fc-pending-bg'
                          }`}
                        >
                          <Lightbulb className="w-3.5 h-3.5 text-fc-pending" aria-hidden="true" />
                          <span>{hintVisible ? 'Ẩn gợi ý tư duy' : 'Gợi ý tư duy'}</span>
                        </button>
                      ) : null}
                      </div>
                    </div>

                    {/* Subtle Hint Box (Hidden until toggled or first mistake; NEVER reveals answer) */}
                    {hintVisible && hintText && !isPassed ? (
                      <div className="rounded-xl bg-fc-pending-bg/90 border border-fc-pending/30 px-4 py-3 text-sm sm:text-base text-fc-pending leading-relaxed flex items-start gap-2.5">
                        <Lightbulb className="w-4 h-4 text-fc-pending shrink-0 mt-1" aria-hidden="true" />
                        <div>
                          <span className="font-bold mr-1">Gợi ý tư duy:</span>
                          <span>{hintText}</span>
                        </div>
                      </div>
                    ) : null}

                    {/* Interactive Sentence with 4 Underlined Parts (A, B, C, D) */}
                    <div className="rounded-2xl bg-white border border-[var(--fc-ui-divider)] p-4 sm:p-6 shadow-2xs">
                      <div className="text-[18px] sm:text-[20px] leading-[2.25] font-medium text-fc-text break-words">
                        {parts.map((part, pIdx) => {
                          if (!part.option) {
                            return <React.Fragment key={`txt-${pIdx}`}>{part.text}</React.Fragment>;
                          }

                          const opt = part.option;
                          const isSelected = selectedOpt === opt;
                          const isLockedWrong = lockedWrongs.includes(opt);
                          const isTrueErrorCompleted = isPassed && currentItem.error_option === opt;
                          const isLockedCorrectSlot =
                            confirmedRightSlot && currentItem.error_option === opt && !isPassed;

                          if (isTrueErrorCompleted) {
                            const fixedPhrase =
                              res?.fixedPhrase ||
                              typed.trim() ||
                              currentItem.accepted_replacements?.[0] ||
                              '';
                            return (
                              <span key={`opt-${opt}`} className="inline mx-0.5 align-baseline">
                                <PedagogicalInkSpan
                                  style="strike"
                                  color="var(--fc-ui-error)"
                                  className="text-fc-error font-semibold"
                                >
                                  {part.text}
                                </PedagogicalInkSpan>
                                <PedagogicalInkSpan
                                  style="underline"
                                  color="var(--fc-study-success)"
                                  className="ml-1.5 font-bold text-fc-success-ink"
                                >
                                  {fixedPhrase}
                                </PedagogicalInkSpan>
                                <sup className="ml-1 text-[11px] font-extrabold text-[var(--fc-study-success)]">
                                  ({opt})
                                </sup>
                              </span>
                            );
                          }

                          return (
                            <button
                              key={`opt-${opt}`}
                              type="button"
                              disabled={isLockedWrong || isPassed}
                              onClick={() => handleSelectOption(currentItem, opt)}
                              className={`inline-flex items-baseline gap-1 mx-0.5 px-1.5 py-0.5 rounded-t-md border-b-2 transition-all text-left leading-[1.4] ${
                                isSelected
                                  ? 'bg-[var(--fc-study-selected)] border-[var(--fc-ui-primary)] text-[var(--fc-ui-primary)] font-bold shadow-2xs'
                                  : isLockedCorrectSlot
                                    ? 'bg-fc-error-bg border-[var(--fc-ui-error)] text-fc-error font-bold'
                                    : isLockedWrong
                                      ? 'bg-fc-success-bg/40 border-fc-success/30 text-fc-muted line-through decoration-fc-success/50 opacity-70 cursor-not-allowed'
                                      : 'bg-fc-selected/35 border-[var(--fc-ui-primary)]/60 text-fc-text hover:bg-[var(--fc-study-selected)]/70 hover:border-[var(--fc-ui-primary)]'
                              }`}
                            >
                              <span>{part.text}</span>
                              <span
                                className={`inline-flex items-center justify-center rounded px-1 py-0 text-[11px] font-extrabold leading-tight ${
                                  isSelected
                                    ? 'bg-[var(--fc-ui-primary)] text-white'
                                    : isLockedWrong
                                      ? 'bg-fc-success-bg text-fc-success-ink no-underline'
                                      : 'bg-fc-divider/80 text-fc-text'
                                }`}
                              >
                                {opt}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 4 Synchronized Option Cards A/B/C/D */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {optionEntries.map(({ option: opt, text: optText }) => {
                        const isSelected = selectedOpt === opt;
                        const isLockedWrong = lockedWrongs.includes(opt);
                        const isTrueErrorCompleted = isPassed && currentItem.error_option === opt;

                        return (
                          <button
                            key={`card-${opt}`}
                            type="button"
                            disabled={isLockedWrong || isPassed}
                            onClick={() => handleSelectOption(currentItem, opt)}
                            className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-left transition-all min-h-[48px] ${
                              isTrueErrorCompleted
                                ? 'bg-[var(--fc-study-success-bg)] border-fc-success/30 text-fc-success-ink font-bold'
                                : isSelected
                                  ? 'bg-[var(--fc-study-selected)] border-[var(--fc-ui-primary)] text-[var(--fc-ui-primary)] font-bold shadow-2xs'
                                  : isLockedWrong
                                    ? 'bg-fc-workspace border-fc-divider text-fc-muted cursor-not-allowed'
                                    : 'bg-white border-[var(--fc-ui-divider)] text-fc-text hover:border-[var(--fc-ui-primary)]/60'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold ${
                                  isTrueErrorCompleted
                                    ? 'bg-fc-success text-white'
                                    : isSelected
                                      ? 'bg-[var(--fc-ui-primary)] text-white'
                                      : isLockedWrong
                                        ? 'bg-fc-divider text-fc-muted'
                                        : 'bg-fc-workspace text-fc-text'
                                }`}
                              >
                                {opt}
                              </span>
                              <span className="text-sm sm:text-base break-words">
                                {optText}
                              </span>
                            </div>

                            {isLockedWrong ? (
                              <span className="shrink-0 text-[11px] font-bold text-fc-success-ink bg-fc-success-bg border border-fc-success/30 px-2 py-0.5 rounded-full">
                                Đúng sẵn
                              </span>
                            ) : isTrueErrorCompleted ? (
                              <span className="shrink-0 text-[11px] font-bold text-fc-success-ink bg-fc-success-bg px-2 py-0.5 rounded-full">
                                Đã sửa
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>

                    {/* "Phẫu thuật Cụm lỗi" 1-line compact bar */}
                    {selectedOpt && !isPassed ? (
                      <div className="rounded-2xl border-2 border-[var(--fc-ui-primary)]/30 bg-white p-4 sm:p-5 space-y-3.5 shadow-2xs">
                        <div className="flex flex-wrap items-center gap-2 text-sm sm:text-base font-bold text-fc-text">
                          <Sparkles className="w-4 h-4 text-[var(--fc-ui-primary)] shrink-0" aria-hidden="true" />
                          <span>
                            Sửa phần <b className="text-[var(--fc-ui-primary)]">({selectedOpt})</b>{' '}
                            <span className="px-2 py-0.5 rounded-md bg-fc-error-bg text-fc-error border border-fc-error/80 font-semibold">
                              &ldquo;{selectedPart?.text}&rdquo;
                            </span>{' '}
                            thành:
                          </span>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2.5">
                          <input
                            type="text"
                            value={typed}
                            spellCheck={false}
                            autoCorrect="off"
                            autoCapitalize="off"
                            autoComplete="off"
                            onPaste={onBlockedPasteOrDrop}
                            onDrop={onBlockedPasteOrDrop}
                            onChange={(e) => {
                              onRecordKeystroke();
                              onChangeFixText(currentItem.id, e.target.value);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && typed.trim()) {
                                e.preventDefault();
                                if (e.nativeEvent.isComposing || e.keyCode === 229) {
                                  return;
                                }
                                handleSubmitSpotAndFix(currentItem);
                              }
                            }}
                            placeholder="Chỉ gõ cụm từ ngắn (1–5 từ)..."
                            className="flex-1 h-12 px-4 text-base font-medium bg-[var(--fc-ui-paper)] border border-[var(--fc-study-control)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-ui-primary)] text-fc-text"
                          />
                          <button
                            type="button"
                            disabled={!typed.trim()}
                            onClick={() => handleSubmitSpotAndFix(currentItem)}
                            className="min-h-[48px] px-5 py-2.5 rounded-xl bg-fc-rail hover:bg-fc-rail-hover text-white text-sm sm:text-base font-bold transition-colors disabled:opacity-45 shrink-0"
                          >
                            Chẩn đoán &amp; Sửa lỗi
                          </button>
                        </div>

                        {/* Live Full-Sentence Preview */}
                        <div className="rounded-xl bg-[var(--fc-study-workspace)] border border-fc-selected-border/70 px-3.5 py-2.5 text-sm sm:text-base leading-relaxed text-fc-text">
                          <span className="text-xs font-extrabold uppercase tracking-wide text-[var(--fc-ui-primary)] block mb-0.5">
                            Xem trước câu hoàn chỉnh:
                          </span>
                          <span>
                            {parts.map((part, pIdx) => {
                              if (part.option === selectedOpt) {
                                return (
                                  <span
                                    key={`prev-${pIdx}`}
                                    className="inline-block px-1.5 py-0.5 mx-0.5 rounded-md bg-white border border-[var(--fc-ui-primary)]/35 font-bold text-[var(--fc-ui-primary)]"
                                  >
                                    {typed.trim() || '...'}
                                  </span>
                                );
                              }
                              return <React.Fragment key={`prev-t-${pIdx}`}>{part.text}</React.Fragment>;
                            })}
                          </span>
                          <span className="sr-only">{reconstructedPreview}</span>
                        </div>
                      </div>
                    ) : !isPassed ? (
                      <div className="text-sm text-fc-muted font-medium px-1">
                        <span lang={lang}>{vi ? 'Chạm vào một phần gạch chân ở câu trên để nhập cụm sửa.'
                          : 'Tap an underlined part above to enter your correction.'}</span>
                      </div>
                    ) : null}

                    {/* Diagnostic / Passed Feedback Banner */}
                    {res ? (
                      <div
                        className={`rounded-xl p-4 border text-sm sm:text-base leading-relaxed space-y-2 ${
                          res.passed
                            ? 'bg-[var(--fc-study-success-bg)] border-fc-success/30 text-fc-success-ink'
                            : 'bg-fc-pending-bg border-fc-pending/30 text-fc-pending'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          {res.passed ? (
                            <CheckCircle2
                              className="w-5 h-5 text-[var(--fc-study-success)] shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                          ) : (
                            <AlertTriangle
                              className="w-5 h-5 text-fc-pending shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                          )}
                          <div className="space-y-1.5 flex-1">
                            <p className="font-medium">{res.message_vi}</p>
                            {!res.passed &&
                            confirmedRightSlot &&
                            wrongFixAttemptsOnRight >= 2 &&
                            currentItem.accepted_replacements?.[0] ? (
                              <p className="text-sm font-bold text-fc-pressed">
                                Tham khảo cụm thay thế chuẩn: &ldquo;
                                {currentItem.accepted_replacements[0]}&rdquo;
                              </p>
                            ) : null}
                          </div>
                        </div>

                        {res.passed && safeIdx < errorFixes.length - 1 ? (
                          <div className="flex justify-end pt-1">
                            <button
                              type="button"
                              onClick={() => setActiveIdx(safeIdx + 1)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-fc-success hover:bg-fc-success-ink text-white text-sm font-bold"
                            >
                              <span>Sang Câu {safeIdx + 2}</span>
                              <ArrowRight className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })()
            : null}
        </div>
      )}
    </div>
  );
};
