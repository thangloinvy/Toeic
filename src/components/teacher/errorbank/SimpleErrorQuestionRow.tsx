import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Dna,
  Eye,
  EyeOff,
  KeyRound,
  MoreHorizontal,
  SlidersHorizontal,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type { ErrorBankRecord, ErrorStatus } from '../../../types';
import { getChoicesForPart } from '../../../types';
import { getTagLabel } from '../../../constants/errorTaxonomy';
import { isPlaceholderListeningQuestionText } from '../../../utils/listeningScriptParser';

export interface SimpleErrorQuestionRowProps {
  item: ErrorBankRecord;
  selected: boolean;
  onSelectChange: (checked: boolean) => void;
  onPreview?: () => void;
  previewed?: boolean;
  taught: boolean;
  taughtAtLabel?: string | null;
  onToggleTaught: () => void;
  assignmentStatusLabel: string;
  justAssigned?: boolean;
  isCoSittingMode: boolean;
  explanationOpen: boolean;
  onToggleExplanation: () => void;
  fullEditorOpen: boolean;
  onToggleFullEditor: () => void;
  onOpenKeyEditor: () => void;
  onOpenTwin?: () => void;
  onDelete: () => void;
  onUpdateStatus: (status: ErrorStatus) => void;
  spacingLockLabel?: string | null;
  unlockBusy?: boolean;
  onUnlockEarly?: () => void;
  renderExpandedDetail?: () => React.ReactNode;
}

/**
 * Clean, hairline-separated Error Bank row matching the teacher review spec:
 * checkbox + code/part/source + wrong count + ⋯ menu
 * spacious question stem
 * 2-column A/B/C/D with red ✕ / green ✓ marks
 * concise 1-line student pick → answer + tag/taught/redo state
 * 2 calm text actions: Xem giải thích · Đánh dấu đã giảng
 * Destructive/admin actions (Sửa đáp án đề gốc, Tạo câu tương tự, Gỡ) live in ⋯ menu.
 */
export const SimpleErrorQuestionRow: React.FC<SimpleErrorQuestionRowProps> = ({
  item,
  selected,
  onSelectChange,
  onPreview,
  previewed,
  taught,
  taughtAtLabel,
  onToggleTaught,
  assignmentStatusLabel,
  justAssigned,
  isCoSittingMode,
  explanationOpen,
  onToggleExplanation,
  fullEditorOpen,
  onToggleFullEditor,
  onOpenKeyEditor,
  onOpenTwin,
  onDelete,
  onUpdateStatus,
  spacingLockLabel,
  unlockBusy,
  onUnlockEarly,
  renderExpandedDetail,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [localReveal, setLocalReveal] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isCoSittingMode) setLocalReveal(false);
  }, [isCoSittingMode]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const hideAnswers = isCoSittingMode && !localReveal;
  const rawPicked = (item.last_selected_option ?? item.selected_option ?? '')
    .toString()
    .trim()
    .toUpperCase();
  const correctKey = (item.correct_option ?? '').toString().trim().toUpperCase();
  const choices = getChoicesForPart(item.part);
  const hasAnyOptionText = choices.some((opt) => {
    const val = item.options?.[opt as keyof typeof item.options];
    return typeof val === 'string' && val.trim().length > 0;
  });

  const stemText =
    item.part <= 4 && isPlaceholderListeningQuestionText(item.question_text)
      ? 'Câu nghe — bấm "Xem giải thích" để mở audio và lời thoại.'
      : item.question_text;

  const tagLabel = item.primary_tag
    ? getTagLabel(item.primary_tag)
    : item.error_tags?.[0]
      ? getTagLabel(item.error_tags[0])
      : 'Chưa gắn nhãn';

  const statusText = [
    tagLabel,
    taught ? 'Đã giảng' : 'Chưa giảng',
    assignmentStatusLabel,
  ]
    .filter(Boolean)
    .join(' · ');

  const wrongCount = Math.max(1, item.wrong_count ?? 1);
  const pickedText = rawPicked ? `HS chọn ${rawPicked}` : 'Bỏ trống';

  return (
    <article
      data-vocab-source={item.source_label}
      className={`py-5 px-2 sm:px-3 transition-colors ${
        justAssigned
          ? 'bg-[var(--fc-study-selected)]/60 ring-1 ring-[var(--fc-study-primary)]/40 rounded-lg'
          : selected
            ? 'bg-[var(--fc-study-selected)]/35'
            : ''
      }`}
    >
      {/* Top row: checkbox · meta · wrong count · ⋯ */}
      <div className="flex items-center justify-between gap-2">
        <label className="flex min-h-[40px] min-w-0 items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={selected}
            onChange={(e) => onSelectChange(e.target.checked)}
            aria-label={`Chọn câu ${item.source_label || `Part ${item.part}`}`}
            className="h-4 w-4 shrink-0 rounded accent-[var(--fc-study-primary)]"
          />
          <span className="truncate text-xs font-semibold text-[var(--fc-ui-muted)]">
            {item.source_label ? `${item.source_label} · ` : ''}Part {item.part}
          </span>
        </label>

        <div className="flex items-center gap-2 shrink-0">
          {onPreview && <button type="button" aria-pressed={Boolean(previewed)} className="fc-button min-h-11 px-2 text-xs" onClick={onPreview}>Xem câu</button>}
          <span className="text-xs font-semibold text-[var(--fc-study-error)] tabular-nums">
            Sai {wrongCount} lần
          </span>

          <div className="relative" ref={menuRef}>
            <button
              ref={triggerRef}
              type="button"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={`Thao tác khác cho câu ${item.source_label || `Part ${item.part}`}`}
              onClick={() => setMenuOpen((v) => !v)}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)] hover:text-[var(--fc-ui-text)]"
            >
              <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label={`Tùy chọn câu ${item.source_label || `Part ${item.part}`}`}
                className="absolute right-0 top-full z-30 mt-1 w-64 rounded-xl border border-[var(--fc-ui-divider)] bg-white p-1.5 shadow-lg space-y-0.5"
              >
                {onOpenTwin && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenTwin();
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                  >
                    <Dna className="w-4 h-4 text-[var(--fc-study-primary)]" aria-hidden="true" />
                    <span>Tạo câu tương tự</span>
                  </button>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onToggleFullEditor();
                  }}
                  className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                >
                  <SlidersHorizontal className="w-4 h-4 text-[var(--fc-ui-muted)]" aria-hidden="true" />
                  <span>{fullEditorOpen ? 'Ẩn chỉnh sửa dữ liệu' : 'Nhãn, audio & trích Paraphrase'}</span>
                </button>

                {spacingLockLabel && onUnlockEarly && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={unlockBusy}
                    onClick={() => {
                      setMenuOpen(false);
                      onUnlockEarly();
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)] disabled:opacity-50"
                  >
                    <Unlock className="w-4 h-4" aria-hidden="true" />
                    <span>Mở khóa sớm ({spacingLockLabel})</span>
                  </button>
                )}

                <div className="px-3 py-1.5">
                  <label className="block text-[11px] font-semibold text-[var(--fc-ui-muted)] mb-1">
                    Trạng thái câu
                  </label>
                  <select
                    value={item.status}
                    onChange={(e) => {
                      onUpdateStatus(e.target.value as ErrorStatus);
                      setMenuOpen(false);
                    }}
                    className="min-h-[38px] w-full rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/50 px-2 text-xs font-semibold text-[var(--fc-ui-text)]"
                  >
                    <option value="new">Mới sai</option>
                    <option value="reviewing">Cần ôn tập</option>
                    <option value="resolved">Câu hỏi đã làm</option>
                    <option value="relapsed">Tái phát</option>
                    <option value="mastered">Đã làm chủ</option>
                  </select>
                </div>

                {!isCoSittingMode && (
                  <>
                    <div className="my-1 border-t border-[var(--fc-ui-divider)]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenKeyEditor();
                      }}
                      className="flex min-h-[44px] w-full items-start gap-2 rounded-lg px-3 py-2 text-left text-sm text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)]"
                    >
                      <KeyRound className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block font-semibold">Sửa đáp án đề gốc</span>
                        <span className="block text-[11px] opacity-85 inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                          Ảnh hưởng kết quả chấm bài
                        </span>
                      </span>
                    </button>
                  </>
                )}

                <div className="my-1 border-t border-[var(--fc-ui-divider)]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onDelete();
                  }}
                  className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)]"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  <span>Gỡ khỏi kho</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Question stem — clean & prominent */}
      <div className="pl-7 space-y-3.5">
        <p className="text-[15px] leading-relaxed font-medium text-[var(--fc-ui-text)] whitespace-pre-line">
          {stemText}
        </p>

        {/* Clean 2-column A/B/C/D choices (NO per-option buttons!) */}
        {hasAnyOptionText && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
            {choices.map((opt) => {
              const text = item.options?.[opt as keyof typeof item.options] ?? '';
              const isCorrect = !hideAnswers && correctKey === opt;
              const isWrongPick = !hideAnswers && rawPicked === opt && opt !== correctKey;
              return (
                <div
                  key={opt}
                  className={`flex items-start justify-between gap-2 py-0.5 ${
                    isCorrect
                      ? 'text-[var(--fc-study-success-ink)] font-semibold'
                      : isWrongPick
                        ? 'text-[var(--fc-study-error)] font-medium'
                        : 'text-[var(--fc-ui-text)]'
                  }`}
                >
                  <span className="min-w-0">
                    <span className="font-semibold mr-1.5">{opt}.</span>
                    <span>{text || '—'}</span>
                  </span>
                  {isWrongPick && (
                    <X className="w-4 h-4 shrink-0 mt-0.5 text-[var(--fc-study-error)]" aria-label="Học sinh chọn sai" />
                  )}
                  {isCorrect && (
                    <Check className="w-4 h-4 shrink-0 mt-0.5 text-[var(--fc-study-success)]" aria-label="Đáp án đúng" />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Concise summary line */}
        <div className="space-y-1 text-xs">
          {!hideAnswers ? (
            <p className="font-semibold text-[var(--fc-ui-text)]">
              <span className="text-[var(--fc-study-error)]">{pickedText}</span>
              <span className="mx-2 text-[var(--fc-ui-muted)]">→</span>
              <span className="text-[var(--fc-study-success-ink)]">
                Đáp án {correctKey || '?'}
              </span>
            </p>
          ) : (
            <p className="text-[var(--fc-ui-muted)] font-medium">
              Đáp án đang ẩn (Chế độ giảng bài)
            </p>
          )}
          <p className="text-[var(--fc-ui-muted)]">{statusText}</p>
        </div>

        {/* Max 2 calm text actions */}
        <div className="flex flex-wrap items-center gap-5 pt-0.5">
          {isCoSittingMode ? (
            <button
              type="button"
              onClick={() => setLocalReveal((v) => !v)}
              className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[var(--fc-study-primary)] hover:underline"
            >
              {hideAnswers ? (
                <>
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Hiện đáp án</span>
                </>
              ) : (
                <>
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Ẩn đáp án</span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              aria-expanded={explanationOpen}
              onClick={onToggleExplanation}
              className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-[var(--fc-study-primary)] hover:underline"
            >
              <span>{explanationOpen ? 'Ẩn giải thích' : 'Xem giải thích'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTaught}
            title={taught && taughtAtLabel ? `Đã giảng lúc ${taughtAtLabel}` : undefined}
            className={`inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold hover:underline ${
              taught ? 'text-[var(--fc-study-success-ink)]' : 'text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]'
            }`}
          >
            {taught && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--fc-study-success)]" aria-hidden="true" />}
            <span>{taught ? 'Đã giảng' : 'Đánh dấu đã giảng'}</span>
          </button>
        </div>

        {/* Calm explanation drawer (only when teacher clicks Xem giải thích) */}
        {explanationOpen && !fullEditorOpen && !hideAnswers && (
          <div className="rounded-xl bg-[var(--fc-ui-workspace)]/65 p-3.5 text-sm text-[var(--fc-ui-text)] space-y-2 leading-relaxed">
            {item.passage_text?.trim() && (
              <p className="text-xs text-[var(--fc-ui-muted)] whitespace-pre-line border-b border-[var(--fc-ui-divider)] pb-2">
                {item.passage_text}
              </p>
            )}
            {item.explanation?.trim() ? (
              <p className="whitespace-pre-line">{item.explanation}</p>
            ) : (
              <p className="text-xs text-[var(--fc-ui-muted)]">
                Chưa có lời giải chi tiết cho câu này.
              </p>
            )}
            {item.evidence_sentence?.trim() && (
              <p className="text-xs text-[var(--fc-study-success-ink)] border-l-2 border-[var(--fc-study-success)] pl-2.5">
                Bằng chứng: “{item.evidence_sentence}”
              </p>
            )}
            {item.teacher_note?.trim() && (
              <p className="text-xs text-[var(--fc-ui-muted)]">
                <strong className="text-[var(--fc-ui-text)]">Ghi chú GV:</strong> {item.teacher_note}
              </p>
            )}
          </div>
        )}

        {/* Full editor / media / key picker / paraphrase drawer (only opened from ⋯ or audio/key action!) */}
        {fullEditorOpen && renderExpandedDetail ? (
          <div className="pt-2 space-y-3 border-t border-[var(--fc-ui-divider)]">
            {renderExpandedDetail()}
          </div>
        ) : null}
      </div>
    </article>
  );
};
