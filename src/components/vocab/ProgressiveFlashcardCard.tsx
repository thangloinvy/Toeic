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
  Zap,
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
      label: hasImage ? '1. Hình ảnh' : '1. Ảnh: Trống',
      available: hasImage,
      active: revealStep >= 1 && hasImage,
    },
    {
      stepNum: 2 as const,
      label: hasExample ? '2. Câu ví dụ' : '2. Ví dụ: Trống',
      available: hasExample,
      active: revealStep >= 2 && hasExample,
    },
    {
      stepNum: 3 as const,
      label: '3. Đáp án',
      available: true,
      active: revealStep >= 3,
    },
  ];

  const isComplete = revealStep >= 3;

  return (
    <div
      onClick={() => {
        if (!isComplete) {
          onAdvanceStep();
        }
      }}
      role={!isComplete ? 'button' : undefined}
      tabIndex={!isComplete ? 0 : undefined}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && e.key === 'Enter' && !isComplete) {
          e.preventDefault();
          onRevealAnswerNow();
        }
      }}
      aria-label={
        !isComplete
          ? `${nextPromptText}. Nhấn Enter để mở đáp án ngay.`
          : `Thẻ từ ${displayWord}`
      }
      className={`bg-white border-2 rounded-2xl p-5 sm:p-7 min-h-[310px] flex flex-col justify-between shadow-xs transition-all ${
        !isComplete
          ? 'border-slate-200 hover:border-indigo-300 cursor-pointer select-none'
          : 'border-indigo-200'
      }`}
    >
      <div className="space-y-4">
        {/* Top bar: Direction badge + 3-dot progressive stepper */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
              direction === 'en_to_vi'
                ? 'bg-sky-50 text-sky-800 border-sky-200'
                : 'bg-indigo-50 text-indigo-800 border-indigo-200'
            }`}
          >
            {direction === 'en_to_vi' ? '🇬🇧 Anh ➔ 🇻🇳 Việt' : '🇻🇳 Việt ➔ 🇬🇧 Anh'}
          </span>

          <div
            className="flex flex-wrap items-center gap-1.5 text-[11px]"
            aria-label="Tiến trình mở gợi ý 3 bước"
          >
            {stepIndicators.map((item, idx) => (
              <React.Fragment key={item.stepNum}>
                {idx > 0 ? <span className="text-slate-300 font-bold">➔</span> : null}
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold border transition-all ${
                    !item.available
                      ? 'bg-slate-50 text-slate-400 border-slate-200/70 opacity-65'
                      : item.active
                        ? item.stepNum === 3
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : 'bg-indigo-50 text-indigo-800 border-indigo-300'
                        : 'bg-white text-slate-500 border-slate-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      !item.available
                        ? 'bg-slate-300'
                        : item.active
                          ? item.stepNum === 3
                            ? 'bg-emerald-600'
                            : 'bg-indigo-600'
                          : 'bg-slate-300'
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* STEP 0: PROMPT ANCHOR (ALWAYS VISIBLE) */}
        {direction === 'en_to_vi' ? (
          <div className="text-center space-y-2.5 py-1">
            <div className="inline-flex flex-wrap items-center justify-center gap-2">
              <span className="text-3xl sm:text-4xl font-extrabold text-slate-950 tracking-tight">
                {displayWord}
              </span>
              {posLabel ? (
                <span className="px-2.5 py-0.5 text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200 rounded-md">
                  {posLabel}
                </span>
              ) : null}
            </div>

            {ipa ? (
              <div className="text-sm font-mono text-indigo-700 font-medium">{ipa}</div>
            ) : null}

            <div
              className="flex flex-wrap items-center justify-center gap-2 pt-1"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => speakEnglishWord(displayWord, 0.95)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-full hover:bg-indigo-100"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Phát âm chuẩn</span>
              </button>
              <button
                type="button"
                onClick={() => speakEnglishWord(displayWord, 0.75)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-full hover:bg-slate-200"
              >
                <span>Nghe chậm 0.75x</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="text-center space-y-2.5 py-2">
            <div className="text-[11px] font-bold uppercase tracking-wide text-indigo-600">
              Nhớ từ tiếng Anh tương ứng
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="text-2xl sm:text-3xl font-extrabold text-indigo-950 tracking-tight leading-snug">
                {card.toeic_meaning}
              </span>
              {posLabel ? (
                <span className="px-2.5 py-0.5 text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-md">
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
            className="rounded-2xl bg-slate-50/90 border border-slate-200 p-3 flex flex-col items-center gap-2 transition-all"
          >
            <div className="w-full flex items-center justify-between text-[11px] font-bold text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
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
              className="h-44 w-full max-w-sm rounded-xl border border-slate-200 object-contain bg-white"
            />
          </div>
        ) : null}

        {/* STEP >= 2: CÂU VÍ DỤ GỢI Ý (NẾU CÓ) */}
        {revealStep >= 2 && hasExample ? (
          <div
            data-testid="progressive-example-hint"
            className={`rounded-2xl border p-4 space-y-2.5 text-left transition-all ${
              direction === 'vi_media_to_en'
                ? 'bg-sky-50/70 border-sky-200'
                : 'bg-indigo-50/50 border-indigo-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wide text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-indigo-600" />
                <span>
                  Gợi ý 2 · Câu ví dụ{' '}
                  {card.source_label ? `(${card.source_label})` : ''}
                </span>
              </span>
            </div>

            {direction === 'en_to_vi' ? (
              <p className="text-sm sm:text-base text-slate-800 leading-relaxed">
                {highlightedSegments.map((seg, idx) =>
                  seg.isTarget ? (
                    <strong
                      key={idx}
                      className="font-bold text-indigo-950 bg-indigo-100/90 px-1.5 py-0.5 rounded-md border border-indigo-200"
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
                  className="text-sm sm:text-base text-slate-900 leading-relaxed font-medium"
                >
                  {clozeResult.segments.map((seg, idx) =>
                    seg.isTarget ? (
                      revealStep >= 3 ? (
                        <span
                          key={idx}
                          data-testid="progressive-cloze-filled"
                          className="inline-block mx-0.5 px-2 py-0.5 rounded-md bg-emerald-100 border border-emerald-400 font-bold text-emerald-950 shadow-2xs transition-all"
                        >
                          {seg.text}
                        </span>
                      ) : (
                        <span
                          key={idx}
                          data-testid="progressive-cloze-blank"
                          className="inline-block mx-0.5 px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 font-mono font-bold text-amber-900 tracking-wider"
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
                      <Keyboard className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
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
                        className="w-full pl-8 pr-3 py-1.5 text-xs sm:text-sm font-medium bg-white border border-sky-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-3 py-1.5 text-xs font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 shrink-0"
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
                <div className="p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-300 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Nghĩa tiếng Việt chuẩn (TOEIC)</span>
                  </div>
                  <div className="text-base sm:text-lg font-extrabold text-emerald-950 leading-snug">
                    {card.toeic_meaning}
                  </div>
                  {vietnameseTranslation ? (
                    <div className="pt-2 mt-2 border-t border-emerald-200/80 text-xs sm:text-sm text-emerald-900">
                      <span className="font-bold">Dịch câu ví dụ: </span>
                      <span>{vietnameseTranslation}</span>
                    </div>
                  ) : null}
                </div>

                {card.common_trap_meaning?.trim() ? (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div className="text-xs sm:text-sm text-rose-900">
                      <span className="font-bold text-rose-700">
                        Nghĩa phổ thông hay nhầm:{' '}
                      </span>
                      <span className="font-medium">{card.common_trap_meaning}</span>
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <div className="p-4 rounded-2xl bg-emerald-50/90 border-2 border-emerald-300 text-center space-y-3">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Đáp án tiếng Anh chuẩn</span>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <span className="text-3xl sm:text-4xl font-extrabold text-slate-950 tracking-tight">
                      {displayWord}
                    </span>
                    {posLabel ? (
                      <span className="px-2.5 py-0.5 text-xs font-bold bg-white text-slate-700 border border-slate-200 rounded-md">
                        {posLabel}
                      </span>
                    ) : null}
                  </div>

                  {ipa ? (
                    <div className="text-sm font-mono font-semibold text-emerald-800">
                      {ipa}
                    </div>
                  ) : null}

                  {typingResult ? (
                    <div className="flex justify-center">
                      {typingResult.status === 'correct' ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 border border-emerald-300 text-xs font-bold text-emerald-900">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Chính xác! Em gõ: &ldquo;{typingResult.typed}&rdquo;</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-100 border border-rose-300 text-xs font-bold text-rose-900">
                          <XCircle className="w-3.5 h-3.5 text-rose-600" />
                          <span>
                            Chưa đúng — Em gõ:{' '}
                            <span className="line-through text-rose-700">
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-white border border-indigo-200 rounded-full hover:bg-indigo-100"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Phát âm chuẩn</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => speakEnglishWord(displayWord, 0.75)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-full hover:bg-slate-100"
                    >
                      <span>Nghe chậm 0.75x</span>
                    </button>
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 bg-white/90 border border-slate-200 rounded-full cursor-pointer hover:bg-white">
                      <input
                        type="checkbox"
                        checked={autoSpeakOnReveal}
                        onChange={onToggleAutoSpeakOnReveal}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>Tự động đọc khi hiện đáp án</span>
                    </label>
                  </div>

                  {vietnameseTranslation ? (
                    <div className="pt-2 border-t border-emerald-200 text-xs sm:text-sm text-emerald-950 text-left">
                      <span className="font-bold">Dịch câu ví dụ: </span>
                      <span>{vietnameseTranslation}</span>
                    </div>
                  ) : null}
                </div>

                {card.common_trap_meaning?.trim() ? (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div className="text-xs sm:text-sm text-rose-900">
                      <span className="font-bold text-rose-700">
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
        <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
          <div className="text-xs sm:text-sm font-semibold text-indigo-700">
            {nextPromptText}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRevealAnswerNow();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 border border-slate-200 hover:border-emerald-300 text-xs font-bold transition-colors shrink-0"
            title="Nhấn phím Enter để mở đáp án luôn nếu em đã thuộc chắc"
          >
            <Zap className="w-3.5 h-3.5 text-amber-500" />
            <span>⚡ Đã nhớ chắc · Hiện đáp án luôn</span>
          </button>
        </div>
      ) : (
        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            {hintsUsed > 0
              ? `Em đã mở ${hintsUsed} gợi ý trước khi xem đáp án`
              : 'Nhớ trực tiếp không cần gợi ý'}
          </span>
          <span>Chọn mức độ nhớ bên dưới (phím 1–4)</span>
        </div>
      )}
    </div>
  );
};
