import { useInstructionLanguage } from '../shared/ExerciseInstruction';
import React, { useMemo } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Image as ImageIcon,
  Keyboard,
  Sparkles,
  Volume2,
  XCircle,
} from 'lucide-react';
import { VocabCardRecord } from '../../types';
import {
  CLOZE_PLACEHOLDER,
  FlashcardRevealStep,
  extractWordDisplayAndPhonetic,
  getRevealStepPrompt,
  highlightTargetWordInSentence,
  maskTargetWordInSentence,
  splitExampleAndTranslation,
} from '../../utils/flashcardClozeMasker';
import { getCachedIpa } from '../../utils/vocabMediaHelper';
import { ResolvedCardDirection, speakEnglishWord } from '../../utils/vocabStudy';
import { TypingCheckResult } from './ReverseRecallCard';
import { VocabMediaPreview } from './VocabMediaPreview';

export interface ProgressiveFlashcardCardProps {
  card: VocabCardRecord;
  direction: ResolvedCardDirection;
  revealStep: FlashcardRevealStep;
  hintsUsed: number;
  onAdvanceStep: () => void;
  onRevealAnswerNow: () => void;
  typedAnswer: string;
  onTypedAnswerChange: (val: string) => void;
  typingResult: TypingCheckResult | null;
  onSubmitTypedAnswer: () => void;
  autoSpeakOnReveal: boolean;
  onToggleAutoSpeakOnReveal: () => void;
}

export const ProgressiveFlashcardCard: React.FC<ProgressiveFlashcardCardProps> = ({
  card,
  direction,
  revealStep,
  hintsUsed,
  onAdvanceStep,
  onRevealAnswerNow,
  typedAnswer,
  onTypedAnswerChange,
  typingResult,
  onSubmitTypedAnswer,
  autoSpeakOnReveal,
  onToggleAutoSpeakOnReveal,
}) => {
  const { displayWord, posLabel, ipa: inlineIpa } = useMemo(
    () => extractWordDisplayAndPhonetic(card.word, card.part_of_speech),
    [card.word, card.part_of_speech]
  );

  const ipa = inlineIpa || getCachedIpa(displayWord);

  const { englishSentence, vietnameseTranslation } = useMemo(
    () => splitExampleAndTranslation(card.example_sentence ?? ''),
    [card.example_sentence]
  );

  const hasImage = Boolean(card.media_url?.trim());
  const hasExample = Boolean(englishSentence);

  const clozeResult = useMemo(
    () => maskTargetWordInSentence(englishSentence, displayWord),
    [englishSentence, displayWord]
  );

  const highlightedSegments = useMemo(
    () => highlightTargetWordInSentence(englishSentence, displayWord),
    [englishSentence, displayWord]
  );

  const nextPromptText = useMemo(
    () => getRevealStepPrompt(revealStep, hasImage, hasExample),
    [revealStep, hasImage, hasExample]
  );

  const stepIndicators = [
    {
      stepNum: 1 as const,
      label: 'Hình ảnh',
      available: hasImage,
      active: revealStep >= 1 && hasImage,
    },
    {
      stepNum: 2 as const,
      label: 'Câu ví dụ',
      available: hasExample,
      active: revealStep >= 2 && hasExample,
    },
    {
      stepNum: 3 as const,
      label: 'Đáp án',
      available: true,
      active: revealStep >= 3,
    },
  ];

  const visibleSteps = stepIndicators.filter(step => step.available);
  const { lang, vi, toggle } = useInstructionLanguage();
  const isComplete = revealStep >= 3;

  return (
    <div
      className={`bg-white border rounded-2xl p-5 sm:p-7 min-h-[310px] flex flex-col justify-between shadow-xs transition-all ${
        !isComplete
          ? 'border-[var(--fc-ui-divider)] hover:border-[var(--fc-study-primary)]/45'
          : 'border-[var(--fc-study-selected-border)]'
      }`}
    >
      <div className="space-y-4">
        {/* Top bar: Front / Back Stage pill + source badge */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--fc-ui-divider)]">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
              isComplete
                ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success)] border-[var(--fc-study-success)]/35'
                : 'bg-[var(--fc-study-selected)] text-[var(--fc-study-hover)] border-[var(--fc-study-selected-border)]'
            }`}
          >
            {isComplete
              ? 'Mặt sau · Bước 2/2: Đã lật thẻ — Chọn lịch ôn'
              : 'Mặt trước · Bước 1/2: Tự nhớ'}
          </span>

          {toggle}
          <div
            className="flex flex-wrap items-center gap-1.5 text-[11px]"
            aria-label="Tiến trình mở gợi ý"
          >
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-muted)] font-semibold border border-[var(--fc-ui-divider)]">
              {card.source_label || (direction === 'en_to_vi' ? 'Anh → Việt' : 'Việt → Anh')}
            </span>
            {!isComplete && visibleSteps.length > 1 && visibleSteps.map((item, idx) => (
              <React.Fragment key={item.stepNum}>
                {idx > 0 ? <span className="text-fc-selected-border font-bold">·</span> : null}
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold border transition-all ${
                    item.active
                      ? 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-primary)]/45'
                      : 'bg-white text-fc-muted border-[var(--fc-ui-divider)]'
                  }`}
                >
                  <span>{item.label}</span>
                </span>
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* STEP 0: PROMPT ANCHOR (ALWAYS VISIBLE — hide IPA & Vietnamese meaning on en_to_vi front for pure active recall!) */}
        {direction === 'en_to_vi' ? (
          <div className="text-center space-y-3 py-2">
            <div className="inline-flex flex-wrap items-center justify-center gap-2.5">
              <span
                style={{ fontFamily: 'var(--fc-font-display)' }}
                className="text-4xl sm:text-[44px] font-semibold text-[var(--fc-ui-text)] tracking-tight"
              >
                {displayWord}
              </span>
              {isComplete && posLabel ? (
                <span className="px-2.5 py-0.5 text-xs font-bold bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-muted)] border border-[var(--fc-ui-divider)] rounded-md">
                  {posLabel}
                </span>
              ) : null}
            </div>

            {isComplete && ipa ? (
              <div className="text-sm font-mono text-[var(--fc-study-primary)] font-medium">{ipa}</div>
            ) : null}

            {/* Active Recall Front: Show context sentence from the book right on the Front (NO meaning leak!) */}
            {!isComplete && hasExample && revealStep < 2 ? (
              <div className="mx-auto max-w-xl rounded-2xl border border-[var(--fc-ui-divider)] border-l-4 border-l-[var(--fc-explore-ribbon)] bg-[var(--fc-ui-paper)] px-5 py-4 text-left space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.09em] text-[var(--fc-ui-muted)]">
                  <BookOpen className="w-3.5 h-3.5 text-[var(--fc-explore-ribbon)]" aria-hidden="true" />
                  <span>Câu ngữ cảnh trong bài đã đọc</span>
                </div>
                <p className="fc-reading-quote">
                  &ldquo;{highlightedSegments.map((seg, idx) =>
                    seg.isTarget ? (
                      <span
                        key={idx}
                        className="font-semibold text-[var(--fc-study-hover)] underline decoration-[var(--fc-study-primary)] underline-offset-4"
                      >
                        {seg.text}
                      </span>
                    ) : (
                      <React.Fragment key={idx}>{seg.text}</React.Fragment>
                    )
                  )}&rdquo;
                </p>
              </div>
            ) : null}

            {!isComplete ? (
              <p className="text-sm text-[var(--fc-ui-muted)]">
                <span lang={lang}>{vi ? 'Thử nhớ nghĩa tiếng Việt và cách đọc của từ trước khi lật thẻ.'
                  : 'Try to remember the Vietnamese meaning and pronunciation before you flip the card.'}</span>
              </p>
            ) : (
              <div
                className="flex flex-wrap items-center justify-center gap-2 pt-1"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => speakEnglishWord(displayWord, 0.95)}
                  className="inline-flex min-h-9 items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[var(--fc-study-hover)] bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] rounded-full hover:bg-[var(--fc-study-selected)]"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Nghe phát âm (A)</span>
                </button>
                <button
                  type="button"
                  onClick={() => speakEnglishWord(displayWord, 0.75)}
                  className="inline-flex min-h-9 items-center gap-1 px-3 py-1.5 text-xs font-medium text-[var(--fc-ui-text)] bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)] rounded-full hover:bg-fc-divider"
                >
                  <span>Nghe chậm 0.75x</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="text-center space-y-2.5 py-2">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--fc-study-primary)]">
              <span lang={lang}>{vi ? 'Nhớ từ tiếng Anh tương ứng' : 'Recall the English word.'}</span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="text-2xl sm:text-3xl font-extrabold text-fc-pressed tracking-tight leading-snug">
                {card.toeic_meaning}
              </span>
              {posLabel ? (
                <span className="px-2.5 py-0.5 text-xs font-bold bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] rounded-md">
                  ({posLabel})
                </span>
              ) : null}
            </div>
          </div>
        )}

        {/* STEP >= 1: HÌNH ẢNH MINH HỌA (NẾU CÓ) */}
        {revealStep >= 1 && hasImage ? (
          <div
            data-testid="progressive-image-hint"
            className="rounded-2xl bg-[var(--fc-study-workspace)]/90 border border-[var(--fc-ui-divider)] p-3 flex flex-col items-center gap-2 transition-all"
          >
            <div className="w-full flex items-center justify-between text-[11px] font-bold text-fc-muted">
              <span className="inline-flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                <span>Gợi ý 1 · Hình ảnh minh họa</span>
              </span>
            </div>
            <VocabMediaPreview
              cardId={card.id}
              variant="full"
              mediaUrl={card.media_url}
              mediaType={card.media_type}
              alt={
                direction === 'en_to_vi'
                  ? `Minh họa ${displayWord}`
                  : 'Hình ảnh gợi ý từ vựng'
              }
              className="h-44 w-full max-w-sm rounded-xl border border-[var(--fc-ui-divider)] object-contain bg-white"
            />
          </div>
        ) : null}

        {/* STEP >= 2: CÂU VÍ DỤ GỢI Ý (NẾU CÓ) */}
        {revealStep >= 2 && hasExample ? (
          <div
            data-testid="progressive-example-hint"
            className={`rounded-2xl border p-4 space-y-2.5 text-left transition-all ${
              direction === 'vi_media_to_en'
                ? 'bg-fc-selected/70 border-fc-selected-border'
                : 'bg-[var(--fc-study-selected)]/50 border-[var(--fc-study-selected-border)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wide text-fc-muted">
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                <span>
                  Gợi ý 2 · Câu ví dụ{' '}
                  {card.source_label ? `(${card.source_label})` : ''}
                </span>
              </span>
            </div>

            {direction === 'en_to_vi' ? (
              <p className="text-sm sm:text-base text-fc-text leading-relaxed">
                {highlightedSegments.map((seg, idx) =>
                  seg.isTarget ? (
                    <strong
                      key={idx}
                      className="font-bold text-fc-pressed bg-fc-selected/90 px-1.5 py-0.5 rounded-md border border-[var(--fc-study-selected-border)]"
                    >
                      {seg.text}
                    </strong>
                  ) : (
                    <React.Fragment key={idx}>{seg.text}</React.Fragment>
                  )
                )}
              </p>
            ) : (
              <div className="space-y-3">
                <p
                  data-testid="progressive-cloze-sentence"
                  className="text-sm sm:text-base text-[var(--fc-ui-text)] leading-relaxed font-medium"
                >
                  {clozeResult.segments.map((seg, idx) =>
                    seg.isTarget ? (
                      revealStep >= 3 ? (
                        <span
                          key={idx}
                          data-testid="progressive-cloze-filled"
                          className="inline-block mx-0.5 px-2 py-0.5 rounded-md bg-[var(--fc-study-success-bg)] border border-fc-success font-bold text-fc-success-ink shadow-2xs transition-all"
                        >
                          {seg.text}
                        </span>
                      ) : (
                        <span
                          key={idx}
                          data-testid="progressive-cloze-blank"
                          className="inline-block mx-0.5 px-2 py-0.5 rounded-md bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 font-mono font-bold text-[var(--fc-study-pending)] tracking-wider"
                        >
                          {CLOZE_PLACEHOLDER}
                        </span>
                      )
                    ) : (
                      <React.Fragment key={idx}>{seg.text}</React.Fragment>
                    )
                  )}
                </p>

                {/* Ô gõ nháp chính tả không bắt buộc ở Bước 2 chiều Việt -> Anh */}
                {revealStep === 2 ? (
                  <form
                    onClick={(e) => e.stopPropagation()}
                    onSubmit={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (typedAnswer.trim()) {
                        onSubmitTypedAnswer();
                      } else {
                        onAdvanceStep();
                      }
                    }}
                    className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-1"
                  >
                    <div className="relative flex-1 min-w-[200px]">
                      <Keyboard className="w-3.5 h-3.5 text-fc-muted absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={typedAnswer}
                        onChange={(e) => onTypedAnswerChange(e.target.value)}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                        }}
                        placeholder="Gõ nháp từ tiếng Anh (không bắt buộc)..."
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        className="w-full pl-8 pr-3 py-1.5 text-xs sm:text-sm font-medium bg-white border border-fc-selected-border rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-3 py-1.5 text-xs font-bold text-white bg-[var(--fc-study-primary)] rounded-xl hover:bg-[var(--fc-study-hover)] shrink-0"
                    >
                      {typedAnswer.trim() ? 'Kiểm tra & Xem đáp án' : 'Xem đáp án'}
                    </button>
                  </form>
                ) : null}
              </div>
            )}
          </div>
        ) : null}

        {/* STEP 3: ĐÁP ÁN CHUẨN */}
        {revealStep === 3 ? (
          <div
            data-testid="progressive-answer-panel"
            onClick={(e) => e.stopPropagation()}
            className="pt-2 space-y-3.5 text-left"
          >
            {direction === 'en_to_vi' ? (
              <>
                <div className="p-4 rounded-2xl bg-[var(--fc-study-success-bg)] border-2 border-[var(--fc-study-success)]/35 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--fc-study-success-ink)]">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Nghĩa tiếng Việt chuẩn (TOEIC)</span>
                  </div>
                  <div className="text-base sm:text-lg font-extrabold text-fc-success-ink leading-snug">
                    {card.toeic_meaning}
                  </div>
                  {vietnameseTranslation ? (
                    <div className="pt-2 mt-2 border-t border-[var(--fc-study-success)]/25 text-xs sm:text-sm text-fc-success-ink">
                      <span className="font-bold">Dịch câu ví dụ: </span>
                      <span>{vietnameseTranslation}</span>
                    </div>
                  ) : null}
                </div>

                {card.common_trap_meaning?.trim() ? (
                  <div className="p-3 rounded-xl bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-fc-error shrink-0 mt-0.5" />
                    <div className="text-xs sm:text-sm text-fc-error">
                      <span className="font-bold text-[var(--fc-study-error)]">
                        Nghĩa phổ thông hay nhầm:{' '}
                      </span>
                      <span className="font-medium">{card.common_trap_meaning}</span>
                    </div>
                  </div>
                ) : null}

                {hasExample ? (
                  <div className="rounded-xl border border-[var(--fc-ui-divider)] border-l-4 border-l-[var(--fc-explore-ribbon)] bg-[var(--fc-ui-paper)] px-4 py-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.09em] text-[var(--fc-ui-muted)]">
                      <BookOpen className="w-3.5 h-3.5 text-[var(--fc-explore-ribbon)]" aria-hidden="true" />
                      <span>Đoạn sách / ngữ cảnh gốc{card.source_label ? ` · ${card.source_label}` : ''}</span>
                    </div>
                    <p className="text-sm sm:text-[15px] leading-relaxed text-[var(--fc-ui-text)]">
                      {highlightedSegments.map((seg, idx) =>
                        seg.isTarget ? (
                          <strong key={idx} className="font-semibold text-[var(--fc-study-hover)] underline decoration-[var(--fc-study-primary)] underline-offset-4">
                            {seg.text}
                          </strong>
                        ) : (
                          <React.Fragment key={idx}>{seg.text}</React.Fragment>
                        )
                      )}
                    </p>
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <div className="p-4 rounded-2xl bg-[var(--fc-study-success-bg)]/90 border-2 border-[var(--fc-study-success)]/35 text-center space-y-3">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--fc-study-success-ink)]">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Đáp án tiếng Anh chuẩn</span>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <span className="text-3xl sm:text-4xl font-extrabold text-fc-text tracking-tight">
                      {displayWord}
                    </span>
                    {posLabel ? (
                      <span className="px-2.5 py-0.5 text-xs font-bold bg-white text-fc-text border border-[var(--fc-ui-divider)] rounded-md">
                        {posLabel}
                      </span>
                    ) : null}
                  </div>

                  {ipa ? (
                    <div className="text-sm font-mono font-semibold text-[var(--fc-study-success-ink)]">
                      {ipa}
                    </div>
                  ) : null}

                  {typingResult ? (
                    <div className="flex justify-center">
                      {typingResult.status === 'correct' ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 text-xs font-bold text-fc-success-ink">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--fc-study-success)]" />
                          <span>Chính xác! Em gõ: &ldquo;{typingResult.typed}&rdquo;</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-fc-error-bg border border-fc-error/30 text-xs font-bold text-fc-error">
                          <XCircle className="w-3.5 h-3.5 text-fc-error" />
                          <span>
                            Chưa đúng — Em gõ:{' '}
                            <span className="line-through text-[var(--fc-study-error)]">
                              {typingResult.typed}
                            </span>
                          </span>
                        </span>
                      )}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => speakEnglishWord(displayWord, 0.95)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--fc-study-primary)] bg-white border border-[var(--fc-study-selected-border)] rounded-full hover:bg-[var(--fc-study-selected)]"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Phát âm chuẩn</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => speakEnglishWord(displayWord, 0.75)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-fc-text bg-white border border-[var(--fc-ui-divider)] rounded-full hover:bg-fc-workspace"
                    >
                      <span>Nghe chậm 0.75x</span>
                    </button>
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-fc-muted bg-white/90 border border-[var(--fc-ui-divider)] rounded-full cursor-pointer hover:bg-white">
                      <input
                        type="checkbox"
                        checked={autoSpeakOnReveal}
                        onChange={onToggleAutoSpeakOnReveal}
                        className="rounded border-[var(--fc-study-control)] text-[var(--fc-study-primary)] focus:ring-[var(--fc-study-primary)]"
                      />
                      <span>Tự động đọc khi hiện đáp án</span>
                    </label>
                  </div>

                  {vietnameseTranslation ? (
                    <div className="pt-2 border-t border-[var(--fc-study-success)]/25 text-xs sm:text-sm text-fc-success-ink text-left">
                      <span className="font-bold">Dịch câu ví dụ: </span>
                      <span>{vietnameseTranslation}</span>
                    </div>
                  ) : null}
                </div>

                {card.common_trap_meaning?.trim() ? (
                  <div className="p-3 rounded-xl bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-fc-error shrink-0 mt-0.5" />
                    <div className="text-xs sm:text-sm text-fc-error">
                      <span className="font-bold text-[var(--fc-study-error)]">
                        Tránh nhầm với nghĩa phổ thông:{' '}
                      </span>
                      <span className="font-medium">{card.common_trap_meaning}</span>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </div>

      {/* CARD FOOTER GUIDE & INSTANT REVEAL ACTION */}
      {!isComplete ? (
        <div className="mt-6 pt-4 border-t border-[var(--fc-ui-divider)] flex flex-col items-center gap-2.5 text-center">
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRevealAnswerNow();
              }}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[var(--fc-study-primary)] px-6 text-sm sm:text-[15px] font-semibold text-white hover:bg-[var(--fc-study-hover)] transition-colors shadow-xs"
            >
              <span>Mở nghĩa &amp; nghe phát âm</span>
            </button>
            <kbd className="fc-kbd" data-active="true">Space</kbd>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[var(--fc-ui-muted)]">
            <span lang={lang}>{vi ? 'Phím 1–4 để chọn lịch ôn sẽ mở sau khi em lật thẻ.'
              : 'After you flip the card, press 1–4 to choose when to review it.'}</span>
            {hasImage ? (
              <button
                type="button"
                onClick={onAdvanceStep}
                className="font-semibold text-[var(--fc-study-primary)] underline underline-offset-4"
              >
                {nextPromptText}
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="mt-4 pt-3 border-t border-[var(--fc-ui-divider)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fc-ui-muted)]">
          <span>
            {hintsUsed > 0
              ? `Em đã mở ${hintsUsed} gợi ý trước khi xem đáp án`
              : 'Nhớ trực tiếp không cần gợi ý'}
          </span>
          <span lang={lang}>{vi ? 'Bấm phím 1–4 để chọn lịch ôn · Phím A nghe lại phát âm'
            : 'Press 1–4 to schedule a review or A to hear the word again.'}</span>
        </div>
      )}
    </div>
  );
};
