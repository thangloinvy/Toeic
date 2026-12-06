import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Lightbulb,
  PenTool,
  Plus,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { ClinicProductionPrompt, ClinicTrapRules } from '../../../types';
import type { TrapValidationResult } from '../../../utils/sentenceTrapValidator';
import { cleanProductionTopicLabel } from '../../../data/structureClinicSeeds';
import { speakEnglishSentence } from '../../../utils/xrayDiffHelper';
import { SyntaxTokenText } from './SyntaxTokenText';

interface Stage4SentenceComposerProps {
  targetStructure: string;
  prompts: ClinicProductionPrompt[];
  trapRules: ClinicTrapRules;
  sentences: Record<string, string>;
  trapResults: Record<string, TrapValidationResult>;
  onChangeSentence: (promptId: string, value: string) => void;
  onCheckPrompt: (promptId: string) => void;
  onRecordKeystroke: () => void;
  onBlockedPasteOrDrop: (e: React.ClipboardEvent | React.DragEvent) => void;
}

function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

function appendScaffoldPhrase(current: string, scaffoldEn: string): string {
  const cleanPhrase = scaffoldEn.replace(/\.{3}$/, '').trim();
  if (!cleanPhrase) return current;
  const trimmedRight = current.replace(/\s+$/, '');
  if (!trimmedRight) {
    return `${cleanPhrase.charAt(0).toUpperCase()}${cleanPhrase.slice(1)} `;
  }
  if (trimmedRight.toLowerCase().includes(cleanPhrase.toLowerCase())) {
    return current;
  }
  const endsWithPunct = /[.!?]$/.test(trimmedRight);
  if (endsWithPunct) {
    const withoutFinalDot = trimmedRight.slice(0, -1).trimEnd();
    return `${withoutFinalDot} ${cleanPhrase}.`;
  }
  return `${trimmedRight} ${cleanPhrase} `;
}

export const Stage4SentenceComposer: React.FC<Stage4SentenceComposerProps> = ({
  targetStructure,
  prompts,
  trapRules,
  sentences,
  trapResults,
  onChangeSentence,
  onCheckPrompt,
  onRecordKeystroke,
  onBlockedPasteOrDrop,
}) => {
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const textareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  const passedCount = prompts.filter((p) => trapResults[p.id]?.isValid).length;
  const minWordsRequired = Math.max(8, trapRules.min_words || 8);

  const handleToggleSpeak = (key: string, text: string) => {
    const clean = text.trim();
    if (!clean) return;
    if (
      speakingKey === key &&
      typeof window !== 'undefined' &&
      typeof window.speechSynthesis !== 'undefined'
    ) {
      window.speechSynthesis.cancel();
      setSpeakingKey(null);
      return;
    }
    setSpeakingKey(key);
    speakEnglishSentence(clean, () => {
      setSpeakingKey((curr) => (curr === key ? null : curr));
    });
  };

  return (
    <div className="bg-[var(--ux-surface)] border border-[var(--ux-line)] rounded-2xl p-5 md:p-7 space-y-6 shadow-xs">
      {/* Pedagogical Header — Zero anti-cheat/paste badges */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--ux-line)] pb-4">
        <div className="space-y-1.5 min-w-0 flex-1">
          <h3 className="text-lg md:text-xl font-extrabold text-[var(--ux-ink)] flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-[var(--ux-accent)]/10 text-[var(--ux-accent)] border border-[var(--ux-accent)]/20 inline-flex items-center justify-center shrink-0">
              <PenTool className="w-4 h-4" aria-hidden="true" />
            </span>
            <span>Chặng 4 · Viết câu thực chiến theo chủ đề</span>
          </h3>
          <p className="text-base text-[var(--ux-ink-2)] leading-relaxed">
            Vận dụng cấu trúc vừa học để diễn đạt trọn vẹn ý tưởng của riêng em bằng tiếng Anh tự nhiên.
          </p>
        </div>

        {prompts.length > 0 ? (
          <span
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-extrabold border tabular-nums shrink-0 ${
              passedCount === prompts.length
                ? 'bg-[#EAF8F2] text-[#0B7352] border-[#119C72]/35'
                : 'bg-[var(--ux-accent)]/8 text-[var(--ux-accent)] border-[var(--ux-accent)]/20'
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
        <div className="p-6 text-center text-base text-[var(--ux-ink-2)] bg-[var(--ux-page)] rounded-xl border border-[var(--ux-line)]">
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

            const isPlayingOwn = speakingKey === `own-${promptObj.id}`;
            const isPlayingSample = speakingKey === `sample-${promptObj.id}`;

            return (
              <div
                key={promptObj.id}
                className="rounded-2xl border border-[var(--ux-line)] bg-[var(--ux-page)]/55 p-4 sm:p-6 space-y-4"
              >
                {/* Clean Prompt Header */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <span className="inline-flex items-center px-3 py-1 rounded-full bg-[var(--ux-ink)] text-white text-xs font-extrabold tracking-wide tabular-nums shrink-0">
                      Câu {idx + 1} / {prompts.length}
                    </span>
                    <span className="text-sm sm:text-base font-extrabold text-[var(--ux-accent)] truncate">
                      {cleanedTopic}
                    </span>
                  </div>

                  {trapRes?.isValid ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EAF8F2] text-[#0B7352] border border-[#119C72]/35 text-xs font-extrabold">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Đạt chuẩn cấu trúc</span>
                    </span>
                  ) : null}
                </div>

                {/* Context Prompt */}
                <p className="text-base md:text-[17px] font-bold text-[var(--ux-ink)] leading-relaxed">
                  {promptObj.context_vi}
                </p>

                {/* Syntax Hint (Lucide Icon + SyntaxTokenText, zero raw emoji) */}
                {promptObj.required_hint_en ? (
                  <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-white border border-[var(--ux-line)] text-sm sm:text-[15px] text-[var(--ux-ink-2)] leading-relaxed">
                    <Lightbulb
                      className="w-4 h-4 text-[var(--ux-accent)] shrink-0 mt-1"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <SyntaxTokenText text={promptObj.required_hint_en} mode="note" />
                    </div>
                  </div>
                ) : null}

                {/* Academic Collocation Scaffolds */}
                {promptObj.vocab_scaffolds && promptObj.vocab_scaffolds.length > 0 ? (
                  <div className="space-y-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--ux-ink-2)]">
                      <Sparkles
                        className="w-3.5 h-3.5 text-[var(--ux-accent)]"
                        aria-hidden="true"
                      />
                      <span>Gợi ý cụm từ học thuật theo đề (bấm để chèn nhanh)</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {promptObj.vocab_scaffolds.map((sc, sIdx) => (
                        <button
                          key={`${promptObj.id}-sc-${sIdx}`}
                          type="button"
                          onClick={() => {
                            onRecordKeystroke();
                            const nextVal = appendScaffoldPhrase(text, sc.en);
                            onChangeSentence(promptObj.id, nextVal);
                            textareaRefs.current[promptObj.id]?.focus();
                          }}
                          className="group inline-flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[var(--ux-accent)]/6 border border-[var(--ux-line)] hover:border-[var(--ux-accent)]/45 text-left text-xs sm:text-[13px] transition-all shadow-2xs"
                        >
                          <Plus
                            className="w-3.5 h-3.5 text-[var(--ux-accent)] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="font-bold text-[var(--ux-ink)]">{sc.en}</span>
                          <span className="text-[var(--ux-ink-2)] font-medium">
                            ({sc.vi})
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {/* Modern Academic Sentence Composer */}
                <div className="rounded-2xl bg-white border-2 border-[var(--ux-line)] focus-within:border-[var(--ux-accent)] focus-within:ring-4 focus-within:ring-[var(--ux-accent)]/12 transition-all shadow-2xs overflow-hidden">
                  <textarea
                    ref={(el) => {
                      textareaRefs.current[promptObj.id] = el;
                    }}
                    rows={3}
                    value={text}
                    spellCheck={false}
                    onPaste={onBlockedPasteOrDrop}
                    onDrop={onBlockedPasteOrDrop}
                    onBlur={() => {
                      if (trimmed) {
                        onCheckPrompt(promptObj.id);
                      }
                    }}
                    onChange={(e) => {
                      onRecordKeystroke();
                      onChangeSentence(promptObj.id, e.target.value);
                    }}
                    placeholder={`Viết 1 câu hoàn chỉnh có chứa "${targetStructure}"...`}
                    aria-label={`Khung viết câu ${idx + 1}: ${cleanedTopic}`}
                    className="w-full px-4 sm:px-5 pt-4 pb-3 bg-transparent text-[17px] sm:text-[18px] leading-[1.65] text-[var(--ux-ink)] placeholder:text-slate-400 resize-none focus:outline-none"
                  />

                  {/* Composer Footer: 3 Live Self-Checks + Audio + Primary CTA */}
                  <div className="px-4 sm:px-5 py-3 bg-[#FAF9FC] border-t border-[var(--ux-line)] flex flex-wrap items-center justify-between gap-3">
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
                              ? 'bg-[#EAF8F2] text-[#0B7352] border-[#119C72]/30'
                              : 'bg-white text-slate-500 border-slate-200'
                          }`}
                        >
                          <CheckCircle2
                            className={`w-3.5 h-3.5 shrink-0 ${
                              chk.ok ? 'text-[var(--ux-mint)]' : 'text-slate-300'
                            }`}
                            aria-hidden="true"
                          />
                          <span>{chk.label}</span>
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 ml-auto">
                      <button
                        type="button"
                        disabled={!trimmed}
                        onClick={() => handleToggleSpeak(`own-${promptObj.id}`, trimmed)}
                        className={`min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                          isPlayingOwn
                            ? 'bg-[var(--ux-accent)] text-white border-[var(--ux-accent)]'
                            : 'bg-white text-[var(--ux-ink)] border-[var(--ux-line)] hover:border-[var(--ux-accent)]/50'
                        }`}
                      >
                        <Volume2 className="w-4 h-4" aria-hidden="true" />
                        <span>{isPlayingOwn ? 'Đang đọc...' : 'Nghe lại câu của em'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onCheckPrompt(promptObj.id)}
                        className="min-h-[42px] inline-flex items-center gap-1.5 px-4 sm:px-5 py-2 rounded-xl bg-[var(--ux-ink)] hover:bg-[var(--ux-accent)] text-white text-sm font-bold transition-colors shadow-2xs"
                      >
                        <span>Duyệt câu viết</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Validation Feedback + Conditional Band 7.5+ Sample Answer */}
                {trapRes ? (
                  trapRes.isValid ? (
                    <div className="space-y-3">
                      <div className="rounded-xl bg-[#EAF8F2] border border-[#119C72]/35 p-4 text-sm sm:text-base leading-relaxed text-[#0B5E43] flex items-start gap-2.5">
                        <CheckCircle2
                          className="w-5 h-5 text-[var(--ux-mint)] shrink-0 mt-0.5"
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

                      {promptObj.sample_answer_en?.trim() ? (
                        <div className="rounded-xl bg-white border border-[var(--ux-accent)]/25 p-4 space-y-2 shadow-2xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-[var(--ux-accent)]">
                              <Sparkles className="w-4 h-4" aria-hidden="true" />
                              <span>Câu mẫu Band 7.5+ tham khảo</span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleSpeak(
                                  `sample-${promptObj.id}`,
                                  promptObj.sample_answer_en
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#F5F3FF] hover:bg-[#EDE9FE] text-[var(--ux-accent)] text-xs font-bold transition-colors"
                            >
                              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>
                                {isPlayingSample ? 'Đang phát...' : 'Nghe câu mẫu'}
                              </span>
                            </button>
                          </div>
                          <p className="text-[16px] sm:text-[17px] leading-relaxed font-semibold text-[var(--ux-ink)]">
                            {promptObj.sample_answer_en}
                          </p>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="rounded-xl bg-[#FFFBEB] border border-amber-300 p-4 space-y-2 text-sm sm:text-base leading-relaxed text-amber-950">
                      <div className="font-extrabold flex items-center gap-2 text-amber-950">
                        <AlertTriangle
                          className="w-5 h-5 text-amber-700 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Gợi ý tinh chỉnh câu ({trapRes.issues.length} điểm):</span>
                      </div>
                      <ul className="space-y-1.5 pl-6 list-disc">
                        {trapRes.issues.map((issue, iIdx) => (
                          <li key={`${promptObj.id}-iss-${iIdx}`}>{issue.message_vi}</li>
                        ))}
                      </ul>
                    </div>
                  )
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
