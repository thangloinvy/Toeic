import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Eye,
  HelpCircle,
  Keyboard,
  Volume2,
  XCircle,
} from 'lucide-react';
import { VocabCardRecord } from '../../types';
import {
  buildLetterMaskHint,
  maskKeywordInSentence,
  speakEnglishWord,
  splitSentenceWithKeywordHighlight,
} from '../../utils/vocabStudy';
import { VocabMediaPreview } from './VocabMediaPreview';

export interface TypingCheckResult {
  status: 'correct' | 'incorrect';
  typed: string;
}

export function renderHighlightedExampleSentence(sentence: string, keyword: string) {
  const parts = splitSentenceWithKeywordHighlight(sentence, keyword);
  return parts.map((part, idx) =>
    part.isMatch ? (
      <strong key={idx} className="font-bold text-slate-950 bg-yellow-100 px-1 rounded">
        {part.text}
      </strong>
    ) : (
      <React.Fragment key={idx}>{part.text}</React.Fragment>
    )
  );
}

interface ReverseRecallCardFrontProps {
  card: VocabCardRecord;
  flipped: boolean;
  showLetterHint: boolean;
  onToggleLetterHint: () => void;
  showContextHint: boolean;
  onToggleContextHint: () => void;
  typingCheckEnabled: boolean;
  onToggleTypingCheck: () => void;
  typedAnswer: string;
  onTypedAnswerChange: (val: string) => void;
  onSubmitTypedAnswer: () => void;
}

export const ReverseRecallCardFront: React.FC<ReverseRecallCardFrontProps> = ({
  card,
  flipped,
  showLetterHint,
  onToggleLetterHint,
  showContextHint,
  onToggleContextHint,
  typingCheckEnabled,
  onToggleTypingCheck,
  typedAnswer,
  onTypedAnswerChange,
  onSubmitTypedAnswer,
}) => {
  const hasMedia = Boolean(card.media_url?.trim());
  const hasExample = Boolean(card.example_sentence?.trim());
  const letterHint = buildLetterMaskHint(card.word);
  const maskedSentence = hasExample
    ? maskKeywordInSentence(card.example_sentence, card.word)
    : '';

  return (
    <div className="space-y-4">
      {/* Top label & optional typing toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-[11px] font-bold text-indigo-700">
          Nhìn ảnh &amp; nghĩa → Nhớ từ tiếng Anh
        </span>

        {!flipped ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleTypingCheck();
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
              typingCheckEnabled
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Keyboard className="w-3 h-3" />
            <span>Gõ kiểm tra chính tả: {typingCheckEnabled ? 'BẬT' : 'TẮT'}</span>
          </button>
        ) : null}
      </div>

      {/* Media nổi bật nửa trên nếu có */}
      {hasMedia ? (
        <div className="flex justify-center">
          <VocabMediaPreview
            cardId={card.id}
            variant="full"
            mediaUrl={card.media_url}
            mediaType={card.media_type}
            alt="Minh họa từ vựng cần nhớ"
            className="h-44 w-full max-w-sm rounded-xl border border-slate-200 object-contain bg-slate-50"
          />
        </div>
      ) : null}

      {/* Nghĩa công sở TOEIC + Badge từ loại (căn giữa gọn gàng khi không có media) */}
      <div className={`text-center space-y-2 ${!hasMedia && !flipped ? 'py-4' : ''}`}>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="text-2xl sm:text-3xl font-extrabold text-indigo-950 tracking-tight">
            {card.toeic_meaning}
          </span>
          {card.part_of_speech ? (
            <span className="px-2.5 py-0.5 text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-md">
              {card.part_of_speech}
            </span>
          ) : null}
        </div>
      </div>

      {/* Gợi ý thông minh + Ô gõ kiểm tra (chỉ hiện khi chưa lật hoặc đang giữ gợi ý gọn) */}
      {!flipped ? (
        <div
          className="space-y-3 pt-1"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onToggleLetterHint}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full border transition-colors ${
                showLetterHint
                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Gợi ý chữ cái</span>
            </button>

            <button
              type="button"
              disabled={!hasExample}
              onClick={onToggleContextHint}
              title={hasExample ? 'Xem câu ví dụ ETS đã che từ khóa' : 'Thẻ này chưa có câu ví dụ'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full border transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                showContextHint
                  ? 'bg-sky-100 text-sky-900 border-sky-300'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Gợi ý ngữ cảnh</span>
            </button>
          </div>

          {showLetterHint && letterHint ? (
            <div className="max-w-md mx-auto px-4 py-2 rounded-xl bg-amber-50 border border-amber-200 text-center">
              <div className="text-[10px] font-bold uppercase text-amber-700 mb-0.5">
                Số chữ cái &amp; ký tự đầu
              </div>
              <div className="font-mono text-base font-bold text-amber-950 tracking-wider whitespace-pre">
                {letterHint}
              </div>
            </div>
          ) : null}

          {showContextHint && maskedSentence ? (
            <div className="max-w-xl mx-auto p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs sm:text-sm text-sky-950 flex items-start gap-2 text-left">
              <BookOpen className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{maskedSentence}</p>
            </div>
          ) : null}

          {typingCheckEnabled ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onSubmitTypedAnswer();
              }}
              className="max-w-sm mx-auto flex items-center gap-2 pt-1"
            >
              <input
                type="text"
                value={typedAnswer}
                onChange={(e) => onTypedAnswerChange(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                }}
                placeholder="Gõ từ tiếng Anh rồi nhấn Enter..."
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                className="flex-1 px-3.5 py-2 text-sm font-medium bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={!typedAnswer.trim()}
                className="px-3.5 py-2 text-xs font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-45 shrink-0"
              >
                Kiểm tra
              </button>
            </form>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

interface ReverseRecallCardBackProps {
  card: VocabCardRecord;
  typingResult: TypingCheckResult | null;
  autoSpeakOnFlip: boolean;
  onToggleAutoSpeakOnFlip: () => void;
}

export const ReverseRecallCardBack: React.FC<ReverseRecallCardBackProps> = ({
  card,
  typingResult,
  autoSpeakOnFlip,
  onToggleAutoSpeakOnFlip,
}) => {
  return (
    <div
      className="mt-5 pt-5 border-t border-slate-100 space-y-4 text-left"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Đáp án tiếng Anh nổi bật + Kết quả gõ + Nút Loa phát âm */}
      <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 text-center space-y-3">
        <div className="text-[11px] font-bold uppercase tracking-wide text-indigo-600">
          Đáp án tiếng Anh
        </div>

        <div className="inline-flex flex-wrap items-center justify-center gap-2">
          <span className="text-3xl sm:text-4xl font-extrabold text-slate-950 tracking-tight">
            {card.word}
          </span>
          {card.part_of_speech ? (
            <span className="px-2.5 py-0.5 text-xs font-bold bg-white text-slate-700 border border-slate-200 rounded-md">
              {card.part_of_speech}
            </span>
          ) : null}
        </div>

        {typingResult ? (
          <div className="flex justify-center">
            {typingResult.status === 'correct' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 border border-emerald-300 text-xs font-bold text-emerald-900">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Chính xác! Bạn gõ: &ldquo;{typingResult.typed}&rdquo;</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-100 border border-rose-300 text-xs font-bold text-rose-900">
                <XCircle className="w-3.5 h-3.5 text-rose-600" />
                <span>
                  Chưa đúng — Bạn gõ:{' '}
                  <span className="line-through text-rose-700">{typingResult.typed}</span>
                </span>
              </span>
            )}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => speakEnglishWord(card.word, 0.95)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-white border border-indigo-200 rounded-full hover:bg-indigo-100"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Phát âm chuẩn</span>
          </button>
          <button
            type="button"
            onClick={() => speakEnglishWord(card.word, 0.75)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-full hover:bg-slate-100"
          >
            <span>Nghe chậm 0.75x</span>
          </button>
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 bg-white/80 border border-slate-200 rounded-full cursor-pointer hover:bg-white">
            <input
              type="checkbox"
              checked={autoSpeakOnFlip}
              onChange={onToggleAutoSpeakOnFlip}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Tự động đọc khi lật thẻ</span>
          </label>
        </div>
      </div>

      {/* Khung nhắc bẫy màu đỏ nhạt */}
      {card.common_trap_meaning?.trim() ? (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-rose-900">
            <span className="font-bold text-rose-700">Tránh nhầm với nghĩa phổ thông: </span>
            <span className="font-medium">{card.common_trap_meaning}</span>
          </div>
        </div>
      ) : null}

      {/* Câu ví dụ gốc có tô đậm từ khóa */}
      {card.example_sentence?.trim() ? (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 flex items-start gap-2">
          <BookOpen className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            {renderHighlightedExampleSentence(card.example_sentence, card.word)}
          </p>
        </div>
      ) : null}
    </div>
  );
};
