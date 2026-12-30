import { useInstructionLanguage } from '../../shared/ExerciseInstruction';
import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  HelpCircle,
  Lightbulb,
  PenTool,
  Sparkles,
} from 'lucide-react';
import type { ClinicProductionPrompt, ClinicTrapRules } from '../../../types';
import {
  computeWordOverlapSimilarity,
  type TrapValidationResult,
} from '../../../utils/sentenceTrapValidator';
import { cleanProductionTopicLabel } from '../../../data/structureClinicSeeds';
import { SyntaxTokenText } from './SyntaxTokenText';

interface Stage4SentenceComposerProps {
  targetStructure: string;
  prompts: ClinicProductionPrompt[];
  trapRules: ClinicTrapRules;
  sentences: Record<string, string>;
  trapResults: Record<string, TrapValidationResult>;
  failedCheckCounts?: Record<string, number>;
  revealedHintsByPrompt?: Record<string, string[]>;
  onRevealScaffoldHint?: (promptId: string, phraseEn: string) => void;
  onChangeSentence: (promptId: string, value: string) => void;
  onCheckPrompt: (promptId: string) => void;
  onRecordKeystroke: () => void;
  onBlockedPasteOrDrop: (e: React.ClipboardEvent | React.DragEvent) => void;
  renderPromptFeedbackButton?: (
    promptObj: ClinicProductionPrompt,
    idx: number,
    currentSentence: string
  ) => React.ReactNode;
}

function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

function escapeRegExp(val: string): string {
  return val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderSentenceWithSuspectHighlights(
  sentence: string,
  suspectPhrases: string[]
): React.ReactNode {
  const cleanPhrases = Array.from(
    new Set(suspectPhrases.map((p) => p.trim()).filter((p) => p.length >= 2))
  ).sort((a, b) => b.length - a.length);

  if (!sentence.trim() || cleanPhrases.length === 0) return sentence;

  const pattern = cleanPhrases.map((p) => escapeRegExp(p).replace(/\s+/g, '\\s+')).join('|');
  const re = new RegExp(`(${pattern})`, 'gi');
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let m: RegExpExecArray | null;

  while ((m = re.exec(sentence)) !== null) {
    if (m.index > cursor) {
      parts.push(
        <React.Fragment key={`txt-${cursor}`}>
          {sentence.slice(cursor, m.index)}
        </React.Fragment>
      );
    }
    parts.push(
      <mark
        key={`hl-${m.index}`}
        className="bg-fc-pending-bg/90 text-fc-error font-bold underline decoration-wavy decoration-fc-error decoration-2 underline-offset-4 px-1 rounded"
      >
        {m[0]}
      </mark>
    );
    cursor = m.index + m[0].length;
  }

  if (cursor < sentence.length) {
    parts.push(
      <React.Fragment key={`end-${cursor}`}>
        {sentence.slice(cursor)}
      </React.Fragment>
    );
  }

  return parts.length > 0 ? parts : sentence;
}

export const Stage4SentenceComposer: React.FC<Stage4SentenceComposerProps> = ({
  targetStructure,
  prompts,
  trapRules,
  sentences,
  trapResults,
  failedCheckCounts = {},
  onRevealScaffoldHint,
  onChangeSentence,
  onCheckPrompt,
  onRecordKeystroke,
  onBlockedPasteOrDrop,
  renderPromptFeedbackButton,
}) => {
  const { lang, vi, toggle } = useInstructionLanguage();
  // Active recall open state per chip (pure visual toggle: false = ONLY Vietnamese visible)
  const [openChipsMap, setOpenChipsMap] = useState<Record<string, boolean>>({});
  // Remembers once the student legitimately unlocked the Band 7.5+ sample for a prompt
  const [sampleUnlockedMap, setSampleUnlockedMap] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setSampleUnlockedMap((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const p of prompts) {
        if (trapResults[p.id]?.isValid && !next[p.id]) {
          next[p.id] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [prompts, trapResults]);

  const passedCount = prompts.filter((p) => {
    const t = trapResults[p.id];
    if (!t?.isValid) return false;
    const unlocked = Boolean(sampleUnlockedMap[p.id] || t.isValid);
    const copiedSample =
      unlocked &&
      p.sample_answer_en?.trim() &&
      computeWordOverlapSimilarity(sentences[p.id] ?? '', p.sample_answer_en) > 0.85;
    return !copiedSample;
  }).length;

  const minWordsRequired = Math.max(8, trapRules.min_words || 8);

  return (
    <div className="bg-[var(--fc-ui-surface)] border border-[var(--fc-ui-divider)] rounded-2xl p-5 md:p-7 space-y-6 shadow-xs">
      {/* Pedagogical Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--fc-ui-divider)] pb-4">
        <div className="space-y-1.5 min-w-0 flex-1">
          <h3 className="text-lg md:text-xl font-extrabold text-[var(--fc-ui-text)] flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-[var(--fc-ui-primary)]/10 text-[var(--fc-ui-primary)] border border-[var(--fc-ui-primary)]/20 inline-flex items-center justify-center shrink-0">
              <PenTool className="w-4 h-4" aria-hidden="true" />
            </span>
            <span>Chặng 4 · Viết câu thực chiến theo chủ đề</span>
          </h3>
          <p className="text-base text-[var(--fc-ui-muted)] leading-relaxed">
            <span lang={lang}>{vi
              ? 'Vận dụng cấu trúc vừa học để diễn đạt trọn vẹn ý tưởng của riêng em bằng tiếng Anh tự nhiên.'
              : 'Use the structure you just learned to express your own ideas in English.'}</span>
            {toggle}
          </p>
        </div>

        {prompts.length > 0 ? (
          <span
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-extrabold border tabular-nums shrink-0 ${
              passedCount === prompts.length
                ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/35'
                : 'bg-[var(--fc-ui-primary)]/8 text-[var(--fc-ui-primary)] border-[var(--fc-ui-primary)]/20'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            <span>
              Hoàn thành {passedCount}/{prompts.length} câu
            </span>
          </span>
        ) : null}
      </div>

      {prompts.length === 0 ? (
        <div className="p-6 text-center text-base text-[var(--fc-ui-muted)] bg-[var(--fc-ui-paper)] rounded-xl border border-[var(--fc-ui-divider)]">
          Phiếu cấu trúc này chưa có đề tự viết nào.
        </div>
      ) : (
        <div className="space-y-6">
          {prompts.map((promptObj, idx) => {
            const text = sentences[promptObj.id] ?? '';
            const trimmed = text.trim();
            const trapRes = trapResults[promptObj.id];
            const cleanedTopic = cleanProductionTopicLabel(
              promptObj.topic_label || `Chủ đề ${idx + 1}`
            );

            const isSampleUnlocked = Boolean(
              sampleUnlockedMap[promptObj.id] || trapRes?.isValid
            );
            const isVerbatimSampleCopy =
              isSampleUnlocked &&
              Boolean(promptObj.sample_answer_en?.trim()) &&
              computeWordOverlapSimilarity(trimmed, promptObj.sample_answer_en) > 0.85;

            const failedAttempts = failedCheckCounts[promptObj.id] ?? 0;
            const showFullRuleTier = failedAttempts >= 2;

            // Live 3 self-checks
            const requiredPatterns = (
              promptObj.must_include_any && promptObj.must_include_any.length > 0
                ? promptObj.must_include_any
                : trapRules.must_include_any?.length
                  ? trapRules.must_include_any
                  : [targetStructure]
            ).filter(Boolean);
            const hasTargetPhrase =
              trimmed.length > 0 &&
              requiredPatterns.some((pat) =>
                trimmed.toLowerCase().includes(pat.toLowerCase())
              );
            const wordCount = countWords(trimmed);
            const hasEnoughWords = wordCount >= minWordsRequired;
            const hasValidCapsAndDot =
              /^[A-Z]/.test(trimmed) && /[.!?]$/.test(trimmed);

            const suspectPhrases = (trapRes?.issues ?? [])
              .map((iss) => iss.matchedText ?? '')
              .filter(Boolean);

            return (
              <div
                key={promptObj.id}
                className="rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)]/55 p-4 sm:p-6 space-y-4"
              >
                {/* Clean Prompt Header + Feedback Button */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <span className="inline-flex items-center px-3 py-1 rounded-full bg-[var(--fc-ui-text)] text-white text-xs font-extrabold tracking-wide tabular-nums shrink-0">
                      Câu {idx + 1} / {prompts.length}
                    </span>
                    <span className="text-sm sm:text-base font-extrabold text-[var(--fc-ui-primary)] truncate">
                      {cleanedTopic}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {trapRes?.isValid && !isVerbatimSampleCopy ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/35 text-xs font-extrabold">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Đạt chuẩn cấu trúc</span>
                      </span>
                    ) : null}
                    {renderPromptFeedbackButton
                      ? renderPromptFeedbackButton(promptObj, idx, text)
                      : null}
                  </div>
                </div>

                {/* Context Prompt */}
                <p className="text-base md:text-[17px] font-bold text-[var(--fc-ui-text)] leading-relaxed">
                  {promptObj.context_vi}
                </p>

                {/* Syntax Hint */}
                {promptObj.required_hint_en ? (
                  <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-white border border-[var(--fc-ui-divider)] text-sm sm:text-[15px] text-[var(--fc-ui-muted)] leading-relaxed">
                    <Lightbulb
                      className="w-4 h-4 text-[var(--fc-ui-primary)] shrink-0 mt-1"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <SyntaxTokenText text={promptObj.required_hint_en} mode="note" />
                    </div>
                  </div>
                ) : null}

                {/* Active Recall Vocab Scaffolds (Vietnamese-first -> Click to reveal English, NO auto-insert, NO copy-drag) */}
                {promptObj.vocab_scaffolds && promptObj.vocab_scaffolds.length > 0 ? (
                  <div className="space-y-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                      <Sparkles
                        className="w-3.5 h-3.5 text-[var(--fc-ui-primary)]"
                        aria-hidden="true"
                      />
                      <span>
                        <span lang={lang}>{vi ? 'Tự nhớ trước rồi bấm thẻ để xem tiếng Anh.'
                          : 'Try to recall the English phrase before tapping the card.'}</span>
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {promptObj.vocab_scaffolds.map((sc, sIdx) => {
                        const chipKey = `${promptObj.id}-sc-${sIdx}`;
                        const isOpen = Boolean(openChipsMap[chipKey]);
                        return (
                          <button
                            key={chipKey}
                            type="button"
                            draggable={false}
                            onDragStart={(e) => e.preventDefault()}
                            onClick={() => {
                              const nextOpen = !isOpen;
                              setOpenChipsMap((prev) => ({
                                ...prev,
                                [chipKey]: nextOpen,
                              }));
                              if (nextOpen) {
                                onRevealScaffoldHint?.(promptObj.id, sc.en);
                              }
                            }}
                            style={{ transitionTimingFunction: 'var(--fc-spring, cubic-bezier(0.22, 1, 0.36, 1))' }}
                            className={`select-none inline-flex flex-wrap items-center gap-1.5 px-3.5 py-2 rounded-xl border text-left text-xs sm:text-[13px] transition-all duration-200 shadow-2xs ${
                              isOpen
                                ? 'bg-[#F5F3FF] border-[var(--fc-ui-primary)]/50 text-[var(--fc-ui-text)]'
                                : 'bg-white hover:bg-fc-workspace border-[var(--fc-ui-divider)] hover:border-[var(--fc-ui-primary)]/40 text-[var(--fc-ui-text)]'
                            }`}
                          >
                            {isOpen ? (
                              <>
                                <EyeOff
                                  className="w-3.5 h-3.5 text-[var(--fc-ui-primary)] shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="font-extrabold text-[var(--fc-ui-primary)]">
                                  {sc.en}
                                </span>
                                <span className="text-[var(--fc-ui-muted)] font-medium">
                                  — {sc.vi}
                                </span>
                              </>
                            ) : (
                              <>
                                <Sparkles
                                  className="w-3.5 h-3.5 text-[var(--fc-ui-primary)] shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="font-semibold text-[var(--fc-ui-text)]">
                                  {sc.vi}
                                </span>
                                <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[var(--fc-ui-primary)] pl-1 border-l border-fc-divider">
                                  <Eye className="w-3 h-3" aria-hidden="true" />
                                  <span>Xem gợi ý</span>
                                </span>
                              </>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* Modern Academic Sentence Composer */}
                <div className="rounded-2xl bg-white border-2 border-[var(--fc-ui-divider)] focus-within:border-[var(--fc-ui-primary)] focus-within:ring-4 focus-within:ring-[var(--fc-ui-primary)]/12 transition-all shadow-2xs overflow-hidden">
                  <textarea
                    rows={3}
                    value={text}
                    spellCheck={false}
                    onPaste={onBlockedPasteOrDrop}
                    onDrop={onBlockedPasteOrDrop}
                    onChange={(e) => {
                      onRecordKeystroke();
                      onChangeSentence(promptObj.id, e.target.value);
                    }}
                    placeholder={`Tự gõ 1 câu hoàn chỉnh có chứa "${targetStructure}"...`}
                    aria-label={`Khung viết câu ${idx + 1}: ${cleanedTopic}`}
                    className="w-full px-4 sm:px-5 pt-4 pb-3 bg-transparent text-[17px] sm:text-[18px] leading-[1.65] text-[var(--fc-ui-text)] placeholder:text-fc-muted resize-none focus:outline-none"
                  />

                  {/* Clean Composer Footer: ONLY 3 Live Self-Checks + Primary CTA */}
                  <div className="px-4 sm:px-5 py-3 bg-[var(--fc-study-workspace)] border-t border-[var(--fc-ui-divider)] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                      {[
                        {
                          ok: hasTargetPhrase,
                          label: 'Có cụm cấu trúc mục tiêu',
                        },
                        {
                          ok: hasEnoughWords,
                          label: `Độ dài câu hoàn chỉnh (≥ ${minWordsRequired} từ)`,
                        },
                        {
                          ok: hasValidCapsAndDot,
                          label: 'Viết hoa đầu câu & dấu chấm kết câu',
                        },
                      ].map((chk) => (
                        <span
                          key={chk.label}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                            chk.ok
                              ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/30'
                              : 'bg-white text-fc-muted border-fc-divider'
                          }`}
                        >
                          <CheckCircle2
                            className={`w-3.5 h-3.5 shrink-0 ${
                              chk.ok ? 'text-[var(--fc-study-success)]' : 'text-fc-selected-border'
                            }`}
                            aria-hidden="true"
                          />
                          <span>{chk.label}</span>
                        </span>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => onCheckPrompt(promptObj.id)}
                      className="ml-auto min-h-[42px] inline-flex items-center gap-1.5 px-4 sm:px-5 py-2 rounded-xl bg-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-primary)] text-white text-sm font-bold transition-colors shadow-2xs"
                    >
                      <span>Duyệt câu viết</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Anti-Copy Guard Warning if editing back to >85% overlap with Sample Answer */}
                {isVerbatimSampleCopy ? (
                  <div className="rounded-xl bg-fc-pending-bg border border-fc-pending/30 p-4 text-sm sm:text-base text-fc-pending flex items-start gap-2.5">
                    <AlertTriangle
                      className="w-5 h-5 text-fc-pending shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="font-semibold">
                      Em hãy diễn đạt bằng ý và từ vựng của riêng em thay vì chép nguyên câu mẫu nhé!
                    </div>
                  </div>
                ) : null}

                {/* 2-Tier Socratic Trap Feedback OR Success + Sample Card */}
                {trapRes && !isVerbatimSampleCopy ? (
                  trapRes.isValid ? (
                    <div className="space-y-3">
                      <div className="rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 p-4 text-sm sm:text-base leading-relaxed text-[var(--fc-study-success-ink)] flex items-start gap-2.5">
                        <CheckCircle2
                          className="w-5 h-5 text-[var(--fc-study-success)] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div>
                          <span className="font-extrabold">
                            Câu hoàn chỉnh &amp; tự nhiên ({trapRes.wordCount} từ)!{' '}
                          </span>
                          <span>
                            Cấu trúc mạch lạc, sẵn sàng để Thầy/Cô nhận xét thêm về ý tưởng học thuật.
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-[var(--fc-study-paper)] border border-fc-pending/30 p-4 space-y-3 text-sm sm:text-base leading-relaxed text-fc-pending">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-extrabold flex items-center gap-2 text-fc-pending">
                          {showFullRuleTier ? (
                            <AlertTriangle
                              className="w-5 h-5 text-fc-pending shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <HelpCircle
                              className="w-5 h-5 text-[var(--fc-ui-primary)] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {showFullRuleTier
                              ? `Gợi ý chi tiết quy tắc (${trapRes.issues.length} điểm cần sửa):`
                              : 'Câu hỏi gợi mở để em tự rà lỗi trước:'}
                          </span>
                        </div>
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-fc-pending-bg text-fc-pending border border-fc-pending/30">
                          {showFullRuleTier ? 'Nấc 2 · Quy tắc chi tiết' : 'Nấc 1 · Tự tư duy'}
                        </span>
                      </div>

                      {suspectPhrases.length > 0 && trimmed ? (
                        <div className="rounded-xl bg-white border border-fc-pending/30 px-4 py-3 text-[15px] sm:text-base text-fc-text leading-relaxed">
                          {renderSentenceWithSuspectHighlights(trimmed, suspectPhrases)}
                        </div>
                      ) : null}

                      <ul className="space-y-2 pl-1">
                        {trapRes.issues.map((issue, iIdx) => (
                          <li
                            key={`${promptObj.id}-iss-${iIdx}`}
                            className="flex items-start gap-2"
                          >
                            <ChevronRight
                              className="w-4 h-4 text-fc-pending shrink-0 mt-1"
                              aria-hidden="true"
                            />
                            <div className="space-y-1">
                              <div className="font-semibold text-fc-text">
                                {showFullRuleTier
                                  ? issue.message_vi
                                  : issue.socratic_hint_vi || issue.message_vi}
                              </div>
                              {!showFullRuleTier && issue.matchedText ? (
                                <div className="text-xs text-fc-muted">
                                  Gợi ý kiểm tra cụm đang gạch gợn sóng:{' '}
                                  <span className="font-bold text-fc-error">
                                    &ldquo;{issue.matchedText}&rdquo;
                                  </span>
                                </div>
                              ) : null}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
                ) : null}

                {/* Unlocked Band 7.5+ Sample Answer (User-select none + non-draggable to require typing) */}
                {isSampleUnlocked && promptObj.sample_answer_en?.trim() ? (
                  <div
                    draggable={false}
                    onDragStart={(e) => e.preventDefault()}
                    className="select-none rounded-xl bg-white border border-[var(--fc-ui-primary)]/25 p-4 space-y-2 shadow-2xs"
                  >
                    <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-[var(--fc-ui-primary)]">
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      <span>Câu mẫu Band 7.5+ tham khảo</span>
                    </div>
                    <p className="text-[16px] sm:text-[17px] leading-relaxed font-semibold text-[var(--fc-ui-text)]">
                      {promptObj.sample_answer_en}
                    </p>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
