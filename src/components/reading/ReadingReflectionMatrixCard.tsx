import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Highlighter,
  MapPin,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type { LabeledEvidenceMark } from '../../utils/evidenceHighlightHelper';
import {
  checkEvidenceMatch,
  REMEDIATION_MAX_EVIDENCE_CHARS,
} from '../../utils/multiSelectRemediationEngine';
import {
  resolveReflectionMatrix,
  type ReflectionMatrixOutcome,
} from '../../utils/readingReflectionMatrix';

export const ReadingReflectionMatrixBadge: React.FC<{
  matrix: ReflectionMatrixOutcome;
  detail?: string;
}> = ({ matrix, detail }) => {
  const toneCardClass =
    matrix.tone === 'success'
      ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/35 text-[var(--fc-study-success-ink)]'
      : matrix.tone === 'pending'
        ? 'bg-[var(--fc-study-pending-bg)] border-[var(--fc-study-pending)]/35 text-[var(--fc-study-pending)]'
        : 'bg-[var(--fc-study-error-bg)] border-[var(--fc-study-error)]/35 text-[var(--fc-study-error)]';

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="reflection-matrix-result"
      data-matrix-code={matrix.code}
      className={`rounded-xl border p-3 space-y-2 ${toneCardClass}`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
            matrix.answerCorrect
              ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/40 text-[var(--fc-study-success-ink)]'
              : 'bg-[var(--fc-study-error-bg)] border-[var(--fc-study-error)]/40 text-[var(--fc-study-error)]'
          }`}
        >
          {matrix.answerCorrect ? (
            <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
          ) : (
            <X className="w-3 h-3 shrink-0" aria-hidden="true" />
          )}
          <span>{matrix.answerBadge}</span>
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
            matrix.evidenceCorrect
              ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/40 text-[var(--fc-study-success-ink)]'
              : 'bg-[var(--fc-study-error-bg)] border-[var(--fc-study-error)]/40 text-[var(--fc-study-error)]'
          }`}
        >
          {matrix.evidenceCorrect ? (
            <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
          ) : (
            <X className="w-3 h-3 shrink-0" aria-hidden="true" />
          )}
          <span>{matrix.evidenceBadge}</span>
        </span>
      </div>
      <div className="space-y-0.5">
        <p
          data-testid="reflection-matrix-headline"
          className="text-sm font-extrabold"
        >
          {matrix.headline}
        </p>
        <p className="text-xs leading-relaxed opacity-95">
          {detail || matrix.guidance}
        </p>
      </div>
    </div>
  );
};

interface ReadingItemReflectionPanelProps {
  itemLabel: string;
  mode: 'true_false' | 'choice' | 'text';
  options?: Array<{ id: string; label: string }>;
  originalAnswerLabel: string;
  isAnswerCorrectFn: (draftAnswer: string) => boolean;
  passage?: string;
  sampleEvidence?: string;
  existingMarks?: readonly LabeledEvidenceMark[];
  externalPickedEvidence?: { text: string; nonce: number } | null;
  onStartPickEvidence?: () => void;
  pickingEvidence?: boolean;
  onFindEvidence?: (quote: string) => void;
  onClose?: () => void;
}

export const ReadingItemReflectionPanel: React.FC<
  ReadingItemReflectionPanelProps
> = ({
  itemLabel,
  mode,
  options = [],
  originalAnswerLabel,
  isAnswerCorrectFn,
  passage,
  sampleEvidence,
  existingMarks = [],
  externalPickedEvidence,
  onStartPickEvidence,
  pickingEvidence = false,
  onFindEvidence,
  onClose,
}) => {
  const [draftAnswer, setDraftAnswer] = useState<string>('');
  const [evidenceText, setEvidenceText] = useState<string>(
    () => existingMarks[0]?.quote ?? ''
  );
  const [result, setResult] = useState<{
    matrix: ReflectionMatrixOutcome;
    detail: string;
    submittedAnswerLabel: string;
  } | null>(null);

  useEffect(() => {
    if (!externalPickedEvidence?.text.trim()) return;
    setEvidenceText(externalPickedEvidence.text.trim());
    setResult(null);
  }, [externalPickedEvidence]);

  const effectiveOptions =
    mode === 'true_false'
      ? [
          { id: 'true', label: 'True' },
          { id: 'false', label: 'False' },
        ]
      : options;

  const resolveDraftLabel = (raw: string): string => {
    if (!raw.trim()) return 'Chưa chọn';
    const match = effectiveOptions.find(
      (opt) => opt.id.toLowerCase() === raw.trim().toLowerCase()
    );
    return match ? match.label : raw.trim();
  };

  const handleCheck = () => {
    const answerCorrect = Boolean(draftAnswer.trim()) && isAnswerCorrectFn(draftAnswer);
    const evRes = checkEvidenceMatch(evidenceText, {
      passage,
      sampleEvidence,
    });
    const matrix = resolveReflectionMatrix(answerCorrect, evRes.passed);
    let detail = matrix.guidance;
    if (!answerCorrect && !evRes.passed && evidenceText.trim()) {
      detail = `${matrix.guidance} (${evRes.feedback})`;
    } else if (answerCorrect && !evRes.passed) {
      detail = evRes.feedback;
    }
    setResult({
      matrix,
      detail,
      submittedAnswerLabel: resolveDraftLabel(draftAnswer),
    });
  };

  const canCheck = Boolean(draftAnswer.trim());

  return (
    <div
      data-testid="reading-reflection-panel"
      className="rounded-xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-workspace)] p-3.5 sm:p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--fc-study-primary)]">
          <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Thử lại 2 bước · {itemLabel}</span>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng khung thử lại"
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[var(--fc-study-muted)] hover:bg-[var(--fc-study-divider)] hover:text-[var(--fc-study-text)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* Step 1: Fix answer */}
      <div className="space-y-1.5">
        <p className="text-xs font-bold text-[var(--fc-study-text)]">
          Bước 1 · Sửa đáp án
        </p>
        {mode === 'text' ? (
          <input
            type="text"
            value={draftAnswer}
            onChange={(e) => {
              setDraftAnswer(e.target.value);
              setResult(null);
            }}
            placeholder="Nhập đáp án mới của em..."
            aria-label={`Đáp án thử lại cho ${itemLabel}`}
            className="w-full min-h-[44px] rounded-[var(--fc-radius-button)] border border-[var(--fc-study-control)] bg-[var(--fc-study-surface)] px-3 text-sm text-[var(--fc-study-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            {effectiveOptions.map((opt) => {
              const selected = draftAnswer === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setDraftAnswer(opt.id);
                    setResult(null);
                  }}
                  className={`min-h-[44px] px-4 rounded-[var(--fc-radius-button)] border text-sm font-semibold transition-colors ${
                    selected
                      ? 'bg-[var(--fc-study-selected)] border-[var(--fc-study-primary)] text-[var(--fc-study-primary)]'
                      : 'bg-[var(--fc-study-surface)] border-[var(--fc-study-divider)] text-[var(--fc-study-text)] hover:border-[var(--fc-study-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Step 2: Select or quote evidence */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor={`reflect-ev-${itemLabel.replace(/\s+/g, '-')}`}
            className="text-xs font-bold text-[var(--fc-study-text)]"
          >
            Bước 2 · Chọn hoặc trích bằng chứng
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            {existingMarks.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setEvidenceText(existingMarks[0].quote);
                  setResult(null);
                }}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-surface)] px-2.5 text-[11px] font-bold text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
              >
                <MapPin className="w-3 h-3" aria-hidden="true" />
                <span>Dùng câu đã tô sáng</span>
              </button>
            ) : null}
            {onStartPickEvidence ? (
              <button
                type="button"
                onClick={onStartPickEvidence}
                className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition-colors ${
                  pickingEvidence
                    ? 'bg-[var(--fc-study-primary)] border-[var(--fc-study-primary)] text-[var(--fc-study-on-primary)]'
                    : 'bg-[var(--fc-study-surface)] border-[var(--fc-study-selected-border)] text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]'
                }`}
              >
                <Highlighter className="w-3 h-3" aria-hidden="true" />
                <span>
                  {pickingEvidence ? 'Đang chọn từ bài đọc...' : 'Chọn từ bài đọc'}
                </span>
              </button>
            ) : null}
          </div>
        </div>
        <textarea
          id={`reflect-ev-${itemLabel.replace(/\s+/g, '-')}`}
          rows={2}
          value={evidenceText}
          maxLength={REMEDIATION_MAX_EVIDENCE_CHARS + 40}
          onChange={(e) => {
            setEvidenceText(e.target.value);
            setResult(null);
          }}
          placeholder="Trích 1–2 câu chứng minh từ bài đọc (tối đa 250 ký tự)..."
          className="w-full rounded-[var(--fc-radius-button)] border border-[var(--fc-study-control)] bg-[var(--fc-study-surface)] px-3 py-2 text-xs sm:text-sm text-[var(--fc-study-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-[var(--fc-study-muted)]">
          Điểm bài nộp gốc luôn được giữ nguyên.
        </span>
        <button
          type="button"
          data-testid="reflection-check-btn"
          disabled={!canCheck}
          onClick={handleCheck}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] px-4 text-xs sm:text-sm font-semibold text-[var(--fc-study-on-primary)] disabled:opacity-45 transition-colors"
        >
          <Sparkles className="w-4 h-4" aria-hidden="true" />
          <span>Kiểm tra 2 bước</span>
        </button>
      </div>

      {result ? (
        <div className="space-y-2">
          <ReadingReflectionMatrixBadge
            matrix={result.matrix}
            detail={result.detail}
          />
          {result.matrix.code === 'completed' ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--fc-study-success)]/35 bg-[var(--fc-study-surface)] px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[var(--fc-study-text)]">
                <CheckCircle2
                  className="w-4 h-4 text-[var(--fc-study-success)] shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Trước: <strong>{originalAnswerLabel}</strong> → Sau khi thử lại:{' '}
                  <strong className="text-[var(--fc-study-success-ink)]">
                    {result.submittedAnswerLabel}
                  </strong>
                  {' · '}Điểm bài nộp gốc giữ nguyên
                </span>
              </span>
              {onFindEvidence && evidenceText.trim() ? (
                <button
                  type="button"
                  onClick={() => onFindEvidence(evidenceText.trim())}
                  className="inline-flex min-h-[36px] items-center gap-1 font-bold text-[var(--fc-study-primary)] hover:underline"
                >
                  <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Xem trong truyện</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
