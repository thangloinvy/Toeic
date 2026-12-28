import { useState } from 'react';
import { Check, MapPin, RotateCcw, X } from 'lucide-react';
import type { TrueFalsePayload } from '../../types/reading';
import type { LabeledEvidenceMark } from '../../utils/evidenceHighlightHelper';
import { resolveTrueFalseItemReview } from '../../utils/readingEngine';
import { ReadingItemReflectionPanel } from './ReadingReflectionMatrixCard';

type Props = {
  items: TrueFalsePayload['items'];
  answers: Record<string, boolean>;
  corrections?: Record<string, string>;
  answerKey: Record<string, boolean>;
  explanations?: Record<string, string> | null;
  evidence: readonly LabeledEvidenceMark[];
  passage?: string;
  selectedItemId?: string | null;
  hideInternalNav?: boolean;
  retryOpenItemId?: string | null;
  onToggleRetryItem?: (itemId: string | null) => void;
  externalPickedEvidence?: { itemId: string; text: string; nonce: number } | null;
  onActiveEvidenceTargetChange?: (itemId: string | null) => void;
  activeEvidenceItemId?: string | null;
  onFind?: (quote: string) => void;
};

export function ReadingJudgmentReview({
  items,
  answers,
  corrections,
  answerKey,
  explanations,
  evidence,
  passage,
  selectedItemId,
  hideInternalNav = false,
  retryOpenItemId = null,
  onToggleRetryItem,
  externalPickedEvidence,
  onActiveEvidenceTargetChange,
  activeEvidenceItemId = null,
  onFind,
}: Props) {
  const [selected, setSelected] = useState<string>();
  const [localRetryItemId, setLocalRetryItemId] = useState<string | null>(null);
  const effectiveRetryId = onToggleRetryItem ? retryOpenItemId : localRetryItemId;
  const setRetryId = (nextId: string | null) => {
    if (onToggleRetryItem) onToggleRetryItem(nextId);
    else setLocalRetryItemId(nextId);
  };

  const rows = items.map((item, index) => ({
    ...item,
    number: index + 1,
    ...resolveTrueFalseItemReview(answers[item.id], answerKey[item.id]),
  }));
  const controlledId = selectedItemId ?? undefined;
  const current =
    (controlledId ? rows.find((row) => row.id === controlledId) : undefined) ??
    rows.find((row) => row.id === selected) ??
    rows.find((row) => row.hasKey && !row.isCorrect) ??
    rows[0];
  if (!current) return null;

  const marks = evidence.filter((mark) => mark.questionLabel === `Câu ${current.number}`);
  const explanation = explanations?.[current.id];
  const canRetry = current.hasKey && !current.isCorrect;
  const isRetryOpen = canRetry && effectiveRetryId === current.id;

  return (
    <div className="book-review">
      {!hideInternalNav && (
        <nav aria-label="Đối chiếu từng câu">
          {rows.map((row) => (
            <button
              type="button"
              key={row.id}
              data-status={row.status}
              aria-pressed={row === current}
              aria-label={`Câu ${row.number}, ${
                !row.hasKey
                  ? 'chưa có đáp án'
                  : row.isCorrect
                    ? 'đúng'
                    : row.status === 'unanswered'
                      ? 'bỏ trống'
                      : 'sai'
              }`}
              onClick={() => {
                setSelected(row.id);
                if (onFind && row.hasKey && !row.isCorrect) {
                  const rowMarks = evidence.filter(
                    (mark) => mark.questionLabel === `Câu ${row.number}`
                  );
                  const targetQuote = rowMarks[0]?.quote ?? explanations?.[row.id];
                  if (targetQuote?.trim()) onFind(targetQuote);
                }
              }}
            >
              {row.number}
              {row.hasKey &&
                (row.isCorrect ? (
                  <Check size={14} aria-hidden />
                ) : row.status === 'unanswered' ? (
                  <span aria-hidden>–</span>
                ) : (
                  <X size={14} aria-hidden />
                ))}
            </button>
          ))}
        </nav>
      )}
      <section aria-live="polite" data-reading-nav-anchor={current.id} tabIndex={-1}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="book-verdict" data-status={current.status}>
            Câu {current.number}
            {current.hasKey && (current.isCorrect ? ' · Chính xác' : ' · Cần xem lại')}
          </p>
          {canRetry && !isRetryOpen && (
            <button
              type="button"
              data-testid="review-retry-item-btn"
              onClick={() => setRetryId(current.id)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] px-3.5 text-xs font-semibold text-[var(--fc-study-primary)] hover:border-[var(--fc-study-primary)]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Thử lại câu này</span>
            </button>
          )}
        </div>
        <h4>{current.text}</h4>
        {corrections && answers[current.id] === false && (
          <p>Câu em sửa · {corrections[current.id] || 'Chưa sửa câu.'}</p>
        )}
        <div className="book-answers">
          <span data-status={current.status}>
            {current.hasKey && (current.isCorrect ? <Check size={19} /> : <X size={19} />)}
            {current.studentAnswer === null
              ? 'Chưa trả lời'
              : `Em chọn ${current.studentAnswer ? 'True' : 'False'}`}
          </span>
          {current.hasKey && !current.isCorrect && (
            <span data-status="correct">
              <Check size={19} />
              Đáp án {current.correctAnswer ? 'True' : 'False'}
            </span>
          )}
        </div>

        {isRetryOpen && (
          <ReadingItemReflectionPanel
            key={current.id}
            itemLabel={`Câu ${current.number}`}
            mode="true_false"
            originalAnswerLabel={
              current.studentAnswer === null
                ? 'Chưa trả lời'
                : current.studentAnswer
                  ? 'True'
                  : 'False'
            }
            isAnswerCorrectFn={(draft) => draft === String(current.correctAnswer)}
            passage={passage}
            sampleEvidence={explanation ?? undefined}
            existingMarks={marks}
            externalPickedEvidence={
              externalPickedEvidence && externalPickedEvidence.itemId === current.id
                ? {
                    text: externalPickedEvidence.text,
                    nonce: externalPickedEvidence.nonce,
                  }
                : null
            }
            pickingEvidence={activeEvidenceItemId === current.id}
            onStartPickEvidence={
              onActiveEvidenceTargetChange
                ? () =>
                    onActiveEvidenceTargetChange(
                      activeEvidenceItemId === current.id ? null : current.id
                    )
                : undefined
            }
            onFindEvidence={onFind}
            onClose={() => {
              setRetryId(null);
              onActiveEvidenceTargetChange?.(null);
            }}
          />
        )}

        {marks.map((mark) => (
          <blockquote key={mark.id} className="fc-evidence-bar">
            <strong>Dẫn chứng em đã tô sáng</strong>
            <p>“{mark.quote}”</p>
            {onFind && (
              <button
                type="button"
                className="inline-flex items-center gap-1"
                onClick={() => onFind(mark.quote)}
              >
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tìm trong truyện</span>
              </button>
            )}
          </blockquote>
        ))}
        {explanation && (
          <div className="book-explanation fc-evidence-bar">
            <strong>Giải thích</strong>
            <p>{explanation}</p>
            {onFind && (
              <button
                type="button"
                className="inline-flex items-center gap-1"
                onClick={() => onFind(explanation)}
              >
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tìm trong truyện</span>
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
