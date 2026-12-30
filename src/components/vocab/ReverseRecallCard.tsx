import { ExerciseInstruction } from '../shared/ExerciseInstruction';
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
      <strong key={idx} className="font-bold text-fc-text bg-fc-pending-bg px-1 rounded">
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
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-fc-selected border border-fc-selected-border text-[11px] font-bold text-fc-hover">
          <ExerciseInstruction en="Use the picture and meaning to recall the English word."
            vi="Nhìn ảnh và nghĩa để nhớ từ tiếng Anh." />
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
                ? 'bg-fc-primary text-white border-fc-primary'
                : 'bg-fc-workspace text-fc-muted border-fc-divider hover:bg-fc-workspace'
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
            className="h-44 w-full max-w-sm rounded-xl border border-fc-divider object-contain bg-fc-workspace"
          />
        </div>
      ) : null}

      {/* Nghĩa công sở TOEIC + Badge từ loại (căn giữa gọn gàng khi không có media) */}
      <div className={`text-center space-y-2 ${!hasMedia && !flipped ? 'py-4' : ''}`}>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="text-2xl sm:text-3xl font-extrabold text-fc-pressed tracking-tight">
            {card.toeic_meaning}
          </span>
          {card.part_of_speech ? (
            <span className="px-2.5 py-0.5 text-xs font-bold bg-fc-selected text-fc-hover border border-fc-selected-border rounded-md">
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
                  ? 'bg-fc-pending-bg text-fc-pending border-fc-pending/30'
                  : 'bg-fc-workspace text-fc-text border-fc-divider hover:bg-fc-workspace'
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
                  ? 'bg-fc-selected text-fc-pressed border-fc-selected-border'
                  : 'bg-fc-workspace text-fc-text border-fc-divider hover:bg-fc-workspace'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Gợi ý ngữ cảnh</span>
            </button>
          </div>

          {showLetterHint && letterHint ? (
            <div className="max-w-md mx-auto px-4 py-2 rounded-xl bg-fc-pending-bg border border-fc-pending/30 text-center">
              <div className="text-[10px] font-bold uppercase text-fc-pending mb-0.5">
                Số chữ cái &amp; ký tự đầu
              </div>
              <div className="font-mono text-base font-bold text-fc-pending tracking-wider whitespace-pre">
                {letterHint}
              </div>
            </div>
          ) : null}

          {showContextHint && maskedSentence ? (
            <div className="max-w-xl mx-auto p-3 rounded-xl bg-fc-selected border border-fc-selected-border text-xs sm:text-sm text-fc-pressed flex items-start gap-2 text-left">
              <BookOpen className="w-4 h-4 text-fc-primary shrink-0 mt-0.5" />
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
                className="flex-1 px-3.5 py-2 text-sm font-medium bg-white border border-fc-selected-border rounded-xl focus:outline-none focus:ring-2 focus:ring-fc-primary"
              />
              <button
                type="submit"
                disabled={!typedAnswer.trim()}
                className="px-3.5 py-2 text-xs font-bold text-white bg-fc-primary rounded-xl hover:bg-fc-hover disabled:opacity-45 shrink-0"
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
      className="mt-5 pt-5 border-t border-fc-divider space-y-4 text-left"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Đáp án tiếng Anh nổi bật + Kết quả gõ + Nút Loa phát âm */}
      <div className="p-4 rounded-2xl bg-fc-selected/70 border border-fc-selected-border text-center space-y-3">
        <div className="text-[11px] font-bold uppercase tracking-wide text-fc-primary">
          Đáp án tiếng Anh
        </div>

        <div className="inline-flex flex-wrap items-center justify-center gap-2">
          <span className="text-3xl sm:text-4xl font-extrabold text-fc-text tracking-tight">
            {card.word}
          </span>
          {card.part_of_speech ? (
            <span className="px-2.5 py-0.5 text-xs font-bold bg-white text-fc-text border border-fc-divider rounded-md">
              {card.part_of_speech}
            </span>
          ) : null}
        </div>

        {typingResult ? (
          <div className="flex justify-center">
            {typingResult.status === 'correct' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-fc-success-bg border border-fc-success/30 text-xs font-bold text-fc-success-ink">
                <CheckCircle2 className="w-3.5 h-3.5 text-fc-success" />
                <span>Chính xác! Bạn gõ: &ldquo;{typingResult.typed}&rdquo;</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-fc-error-bg border border-fc-error/30 text-xs font-bold text-fc-error">
                <XCircle className="w-3.5 h-3.5 text-fc-error" />
                <span>
                  Chưa đúng — Bạn gõ:{' '}
                  <span className="line-through text-fc-error">{typingResult.typed}</span>
                </span>
              </span>
            )}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => speakEnglishWord(card.word, 0.95)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-fc-hover bg-white border border-fc-selected-border rounded-full hover:bg-fc-selected"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Phát âm chuẩn</span>
          </button>
          <button
            type="button"
            onClick={() => speakEnglishWord(card.word, 0.75)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-fc-text bg-white border border-fc-divider rounded-full hover:bg-fc-workspace"
          >
            <span>Nghe chậm 0.75x</span>
          </button>
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-fc-muted bg-white/80 border border-fc-divider rounded-full cursor-pointer hover:bg-white">
            <input
              type="checkbox"
              checked={autoSpeakOnFlip}
              onChange={onToggleAutoSpeakOnFlip}
              className="rounded border-fc-control text-fc-primary focus:ring-fc-primary"
            />
            <span>Tự động đọc khi lật thẻ</span>
          </label>
        </div>
      </div>

      {/* Khung nhắc bẫy màu đỏ nhạt */}
      {card.common_trap_meaning?.trim() ? (
        <div className="p-3 rounded-xl bg-fc-error-bg border border-fc-error/30 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-fc-error shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-fc-error">
            <span className="font-bold text-fc-error">Tránh nhầm với nghĩa phổ thông: </span>
            <span className="font-medium">{card.common_trap_meaning}</span>
          </div>
        </div>
      ) : null}

      {/* Câu ví dụ gốc có tô đậm từ khóa */}
      {card.example_sentence?.trim() ? (
        <div className="p-3.5 rounded-xl bg-fc-workspace border border-fc-divider text-xs sm:text-sm text-fc-text flex items-start gap-2">
          <BookOpen className="w-4 h-4 text-fc-muted shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            {renderHighlightedExampleSentence(card.example_sentence, card.word)}
          </p>
        </div>
      ) : null}
    </div>
  );
};
