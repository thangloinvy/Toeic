import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Highlighter,
  Loader2,
  MapPin,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type {
  MultiSelectRemediationItemSubmission,
  MultiSelectRemediationState,
  ReadingActivityRecord,
} from '../../types/reading';
import {
  MultiSelectRemediationTask,
  REMEDIATION_MAX_EVIDENCE_CHARS,
  REMEDIATION_MIN_CHARS,
  REMEDIATION_MIN_WORDS,
  computeMultiSelectRemediationProgress,
  evaluateMultiSelectRemediationItem,
  validateRemediationInput,
} from '../../utils/multiSelectRemediationEngine';
import {
  resolveReflectionMatrix,
  type ReflectionMatrixOutcome,
} from '../../utils/readingReflectionMatrix';
import { ReadingReflectionMatrixBadge } from './ReadingReflectionMatrixCard';

interface MultiSelectRemediationPanelProps {
  activity: ReadingActivityRecord;
  tasks: MultiSelectRemediationTask[];
  passage?: string;
  savedState?: MultiSelectRemediationState | null;
  readOnly?: boolean;
  saving?: boolean;
  externalSelectedEvidence?: { itemId: string; text: string; nonce: number } | null;
  onActiveEvidenceTargetChange?: (itemId: string | null) => void;
  onJumpToEvidence?: (evidenceText: string) => void;
  onSaveState?: (next: MultiSelectRemediationState) => Promise<void> | void;
}

interface CardDraft {
  correctionText: string;
  evidenceText: string;
}

export const MultiSelectRemediationPanel: React.FC<
  MultiSelectRemediationPanelProps
> = ({
  activity,
  tasks,
  passage,
  savedState,
  readOnly = false,
  saving = false,
  externalSelectedEvidence,
  onActiveEvidenceTargetChange,
  onJumpToEvidence,
  onSaveState,
}) => {
  const savedItems = useMemo(() => savedState?.items ?? {}, [savedState]);

  const [drafts, setDrafts] = useState<Record<string, CardDraft>>({});
  const [localFeedback, setLocalFeedback] = useState<
    Record<string, { passed: boolean; message: string; matrix: ReflectionMatrixOutcome }>
  >({});
  const [pickingForItemId, setPickingForItemId] = useState<string | null>(null);
  const [passageOpen, setPassageOpen] = useState<boolean>(Boolean(passage));
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);

  // Sync saved drafts when submission reloads
  useEffect(() => {
    setDrafts((prev) => {
      const next: Record<string, CardDraft> = { ...prev };
      for (const task of tasks) {
        const saved = savedItems[task.itemId];
        if (saved) {
          next[task.itemId] = {
            correctionText: saved.correction_text ?? '',
            evidenceText: saved.evidence_text ?? '',
          };
        } else if (!next[task.itemId]) {
          next[task.itemId] = {
            correctionText: '',
            evidenceText: '',
          };
        }
      }
      return next;
    });
  }, [tasks, savedItems]);

  // Accept highlighted text pushed from parent passage / FcSelectionTooltip
  useEffect(() => {
    if (!externalSelectedEvidence || !externalSelectedEvidence.text.trim()) return;
    const { itemId, text } = externalSelectedEvidence;
    const clean = text.trim();
    if (!tasks.some((t) => t.itemId === itemId)) return;
    if (clean.length > REMEDIATION_MAX_EVIDENCE_CHARS) {
      setSelectionNotice(
        `Đoạn vừa chọn dài ${clean.length} ký tự (vượt giới hạn ${REMEDIATION_MAX_EVIDENCE_CHARS} ký tự) — hãy bôi đen ngắn gọn 1–2 câu chứng minh!`
      );
      const timer = window.setTimeout(() => setSelectionNotice(null), 3600);
      return () => window.clearTimeout(timer);
    }
    setDrafts((prev) => ({
      ...prev,
      [itemId]: {
        correctionText: prev[itemId]?.correctionText ?? '',
        evidenceText: clean,
      },
    }));
    setSelectionNotice('Đã điền đoạn trích từ bài đọc vào ô Bằng chứng!');
    const timer = window.setTimeout(() => setSelectionNotice(null), 2600);
    return () => window.clearTimeout(timer);
  }, [externalSelectedEvidence, tasks]);

  const progress = useMemo(
    () => computeMultiSelectRemediationProgress(tasks, savedState),
    [tasks, savedState]
  );

  const passageSentences = useMemo(() => {
    if (!passage?.trim()) return [];
    return passage
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [passage]);

  const setEvidenceTarget = (itemId: string | null) => {
    setPickingForItemId(itemId);
    onActiveEvidenceTargetChange?.(itemId);
    if (itemId && passage) {
      setPassageOpen(true);
    }
  };

  const applyPassageQuote = (rawQuote: string) => {
    const clean = rawQuote.trim();
    if (!clean) return;
    if (clean.length > REMEDIATION_MAX_EVIDENCE_CHARS) {
      setSelectionNotice(
        `Đoạn vừa chọn dài ${clean.length} ký tự (vượt giới hạn ${REMEDIATION_MAX_EVIDENCE_CHARS} ký tự) — hãy bôi đen ngắn gọn 1–2 câu chứng minh!`
      );
      window.setTimeout(() => setSelectionNotice(null), 3600);
      return;
    }
    const targetId =
      pickingForItemId ??
      tasks.find((t) => !savedItems[t.itemId]?.passed)?.itemId ??
      tasks[0]?.itemId;
    if (!targetId) return;

    setDrafts((prev) => ({
      ...prev,
      [targetId]: {
        correctionText: prev[targetId]?.correctionText ?? '',
        evidenceText: clean,
      },
    }));
    setSelectionNotice(`Đã điền bằng chứng cho câu #${tasks.find((t) => t.itemId === targetId)?.itemIndex ?? targetId}!`);
    setPickingForItemId(null);
    onActiveEvidenceTargetChange?.(null);
    window.setTimeout(() => setSelectionNotice(null), 2600);
  };

  const handlePassageMouseUp = () => {
    if (readOnly || !passage) return;
    const sel = window.getSelection()?.toString().trim() ?? '';
    if (sel.length >= 6) {
      applyPassageQuote(sel);
    }
  };

  const handleCheckItem = async (task: MultiSelectRemediationTask) => {
    if (readOnly || !onSaveState) return;
    const draft = drafts[task.itemId] ?? { correctionText: '', evidenceText: '' };
    const evalRes = evaluateMultiSelectRemediationItem(
      task,
      {
        correctionText: draft.correctionText,
        evidenceText: draft.evidenceText,
      },
      passage
    );

    setLocalFeedback((prev) => ({
      ...prev,
      [task.itemId]: {
        passed: evalRes.passed,
        message: evalRes.feedback,
        matrix: evalRes.matrix,
      },
    }));

    const nowIso = new Date().toISOString();
    const nextItem: MultiSelectRemediationItemSubmission = {
      item_id: task.itemId,
      kind: task.kind,
      correction_text:
        task.kind === 'wrong_extra' ? draft.correctionText.trim() : undefined,
      evidence_text: draft.evidenceText.trim(),
      passed: evalRes.passed,
      feedback: evalRes.feedback,
      checked_at: nowIso,
    };

    const nextItems: Record<string, MultiSelectRemediationItemSubmission> = {
      ...savedItems,
      [task.itemId]: nextItem,
    };
    const nextCompleted = tasks.every((t) => Boolean(nextItems[t.itemId]?.passed));
    const nextState: MultiSelectRemediationState = {
      items: nextItems,
      completed: nextCompleted,
      completed_at: nextCompleted ? savedState?.completed_at ?? nowIso : undefined,
      updated_at: nowIso,
    };

    await onSaveState(nextState);
  };

  if (tasks.length === 0) return null;

  const progressPct =
    progress.totalCount > 0
      ? Math.round((progress.passedCount / progress.totalCount) * 100)
      : 0;

  return (
    <div
      id={`ms-remediation-${activity.id}`}
      className={`mt-4 rounded-2xl border-2 p-4 sm:p-5 space-y-4 transition-colors ${
        progress.allPassed
          ? 'bg-fc-success-bg/40 border-fc-success/30'
          : 'bg-fc-workspace/80 border-fc-selected-border'
      }`}
    >
      {/* Remediation Header + Progress Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-fc-divider/80">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-sm sm:text-base font-extrabold text-fc-text">
            <RotateCcw className="w-4 h-4 text-fc-primary shrink-0" />
            <span>Làm lại: Sửa thông tin &amp; Tìm bằng chứng</span>
          </div>
          <p className="text-xs text-fc-muted">
            {readOnly
              ? 'Kết quả sửa lỗi sai và trích dẫn bằng chứng từ bài đọc của học sinh:'
              : 'Lịch sử chọn checkbox gốc đã được giữ nguyên. Hãy hoàn thành từng thẻ bên dưới để khắc phục hết lỗi sai và câu bỏ sót.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`px-3 py-1 rounded-full text-xs font-extrabold border tabular-nums ${
              progress.allPassed
                ? 'bg-fc-success text-white border-fc-success'
                : 'bg-fc-selected text-fc-pressed border-fc-selected-border'
            }`}
          >
            {progress.allPassed
              ? 'Đã hoàn thành sửa lỗi ✓'
              : `Đã khắc phục ${progress.passedCount}/${progress.totalCount} lỗi`}
          </span>
        </div>
      </div>

      {/* Slim Progress Bar */}
      <div className="w-full h-2 rounded-full bg-fc-divider overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${
            progress.allPassed ? 'bg-fc-success' : 'bg-fc-primary'
          }`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Interactive Passage Box (if passage exists) */}
      {passage && passage.trim() ? (
        <div className="rounded-xl bg-white border border-fc-selected-border overflow-hidden">
          <button
            type="button"
            onClick={() => setPassageOpen((v) => !v)}
            className="w-full px-3.5 py-2.5 bg-fc-selected/60 hover:bg-fc-selected flex items-center justify-between gap-2 text-xs font-bold text-fc-pressed"
          >
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-fc-primary" />
              <span>
                Đoạn trích bài đọc đối chiếu{' '}
                {!readOnly
                  ? pickingForItemId
                    ? `(Đang chọn cho Câu #${
                        tasks.find((t) => t.itemId === pickingForItemId)?.itemIndex ?? ''
                      } — bấm câu hoặc bôi đen văn bản)`
                    : '(Bôi đen hoặc bấm "Chọn từ bài đọc" ở từng thẻ)'
                  : ''}
              </span>
            </span>
            <span className="text-fc-hover">{passageOpen ? 'Thu gọn' : 'Mở bài đọc'}</span>
          </button>

          {passageOpen ? (
            <div className="p-3.5 space-y-2.5" onMouseUp={handlePassageMouseUp}>
              {!readOnly && pickingForItemId ? (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-fc-hover flex items-center gap-1">
                    <Highlighter className="w-3.5 h-3.5" />
                    <span>Bấm 1 câu dưới đây hoặc bôi đen đoạn văn để điền nhanh Bằng chứng:</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {passageSentences.map((sent, sIdx) => (
                      <button
                        key={sIdx}
                        type="button"
                        onClick={() => applyPassageQuote(sent)}
                        className="text-left text-xs px-2.5 py-1.5 rounded-lg bg-fc-selected/70 hover:bg-fc-selected border border-fc-selected-border text-fc-text transition-colors"
                      >
                        {sent}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-fc-text leading-relaxed select-text whitespace-pre-line">
                  {passage}
                </p>
              )}

              {selectionNotice ? (
                <div className="px-3 py-1.5 rounded-lg bg-fc-success-bg border border-fc-success/30 text-xs font-bold text-fc-success-ink">
                  ✓ {selectionNotice}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Task Cards */}
      <div className="space-y-3.5">
        {tasks.map((task) => {
          const savedItem = savedItems[task.itemId];
          const isPassed = Boolean(savedItem?.passed);
          const draft = drafts[task.itemId] ?? {
            correctionText: savedItem?.correction_text ?? '',
            evidenceText: savedItem?.evidence_text ?? '',
          };
          const fb =
            localFeedback[task.itemId] ??
            (savedItem?.feedback
              ? {
                  passed: savedItem.passed,
                  message: savedItem.feedback,
                  matrix: resolveReflectionMatrix(
                    savedItem.passed,
                    Boolean(savedItem.evidence_text?.trim()) && savedItem.passed
                  ),
                }
              : null);

          const isWrongExtra = task.kind === 'wrong_extra';
          const corrVal = validateRemediationInput(draft.correctionText);
          const evVal = validateRemediationInput(draft.evidenceText, {
            maxChars: REMEDIATION_MAX_EVIDENCE_CHARS,
          });
          const canSubmitItem = isWrongExtra
            ? corrVal.valid && evVal.valid
            : evVal.valid;

          const cardTheme = isPassed
            ? 'bg-fc-success-bg/70 border-fc-success/30'
            : isWrongExtra
              ? 'bg-fc-error-bg/60 border-fc-error/30'
              : 'bg-fc-pending-bg/70 border-fc-pending/30';

          const isTargetingThis = pickingForItemId === task.itemId;

          return (
            <div
              key={task.itemId}
              className={`rounded-2xl border p-4 space-y-3 transition-all ${cardTheme}`}
            >
              {/* Card Title + Status Pill */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                        isPassed
                          ? 'bg-fc-success text-white'
                          : isWrongExtra
                            ? 'bg-fc-error text-white'
                            : 'bg-fc-pending text-white'
                      }`}
                    >
                      {isWrongExtra
                        ? `Câu #${task.itemIndex} · Chọn nhầm ("Thừa")`
                        : `Câu #${task.itemIndex} · Bỏ sót ("Đáp án đúng")`}
                    </span>
                    {isPassed ? (
                      <span className="inline-flex items-center gap-1 text-xs font-extrabold text-fc-success-ink">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Đã khắc phục</span>
                      </span>
                    ) : null}
                  </div>
                  <p className="text-sm font-bold text-fc-text">
                    &ldquo;{task.text}&rdquo;
                  </p>
                </div>
              </div>

              {readOnly ? (
                /* Teacher Grading Inspection View */
                <div className="space-y-2 text-xs sm:text-sm">
                  {!savedItem ? (
                    <div className="px-3 py-2 rounded-xl bg-white/80 border border-fc-divider text-fc-muted italic">
                      Học sinh chưa thực hiện sửa lỗi &amp; tìm bằng chứng cho câu này.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="p-3 rounded-xl bg-white border border-fc-divider space-y-1.5">
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-fc-muted">
                          Bài sửa của học sinh
                        </div>
                        {isWrongExtra ? (
                          <div>
                            <span className="font-bold text-fc-text">
                              Sửa lại đúng:{' '}
                            </span>
                            <span className="text-fc-text">
                              {savedItem.correction_text || '—'}
                            </span>
                          </div>
                        ) : null}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-bold text-fc-text">
                              Bằng chứng:{' '}
                            </span>
                            <span className="text-fc-text italic">
                              &ldquo;{savedItem.evidence_text || '—'}&rdquo;
                            </span>
                          </div>
                          {onJumpToEvidence && savedItem.evidence_text ? (
                            <button
                              type="button"
                              onClick={() => onJumpToEvidence(savedItem.evidence_text)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-fc-selected hover:bg-fc-selected-border border border-fc-selected-border text-[11px] font-bold text-fc-hover shrink-0"
                            >
                              <MapPin className="w-3 h-3" />
                              <span>Xem trong truyện</span>
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {task.correction || task.evidence ? (
                        <div className="p-3 rounded-xl bg-fc-success-bg/90 border border-fc-success/30 space-y-1.5 text-fc-success-ink">
                          <div className="text-[11px] font-extrabold uppercase tracking-wider text-fc-success-ink">
                            Đáp án mẫu tham khảo
                          </div>
                          {isWrongExtra && task.correction ? (
                            <div>
                              <span className="font-bold">Sửa đúng: </span>
                              <span>{task.correction}</span>
                            </div>
                          ) : null}
                          {task.evidence ? (
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-bold">Bằng chứng: </span>
                                <span className="italic">&ldquo;{task.evidence}&rdquo;</span>
                              </div>
                              {onJumpToEvidence ? (
                                <button
                                  type="button"
                                  onClick={() => onJumpToEvidence(task.evidence!)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-fc-success-bg border border-fc-success/30 text-[11px] font-bold text-fc-success-ink shrink-0"
                                >
                                  <MapPin className="w-3 h-3" />
                                  <span>Xem trong truyện</span>
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              ) : (
                /* Student Interactive Remediation Inputs */
                <div className="space-y-3">
                  {isWrongExtra ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-extrabold text-fc-text">
                          1. Sửa lại thông tin cho đúng theo bài đọc:
                        </label>
                        <span
                          className={`text-[11px] font-semibold tabular-nums ${
                            corrVal.valid ? 'text-fc-success-ink' : 'text-fc-muted'
                          }`}
                        >
                          {corrVal.charCount}/{REMEDIATION_MIN_CHARS} ký tự ·{' '}
                          {corrVal.wordCount}/{REMEDIATION_MIN_WORDS} từ
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        value={draft.correctionText}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [task.itemId]: {
                              ...draft,
                              correctionText: e.target.value,
                            },
                          }))
                        }
                        placeholder="Viết lại sự thật đúng theo bài đọc (tránh chép nguyên câu sai)..."
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-fc-control rounded-xl focus:outline-none focus:ring-2 focus:ring-fc-primary"
                      />
                    </div>
                  ) : null}

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-extrabold text-fc-text">
                        {isWrongExtra
                          ? '2. Bằng chứng trong bài đọc (chứng minh câu trên sai):'
                          : 'Bằng chứng trong bài đọc (chứng minh nhận định này đúng):'}
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setEvidenceTarget(isTargetingThis ? null : task.itemId)
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                            isTargetingThis
                              ? 'bg-fc-primary text-white border-fc-primary'
                              : 'bg-white text-fc-hover border-fc-selected-border hover:bg-fc-selected'
                          }`}
                        >
                          <Highlighter className="w-3 h-3" />
                          <span>
                            {isTargetingThis
                              ? 'Đang chờ chọn từ bài đọc...'
                              : 'Chọn từ bài đọc'}
                          </span>
                        </button>
                        <span
                          className={`text-[11px] font-semibold tabular-nums ${
                            evVal.charCount > REMEDIATION_MAX_EVIDENCE_CHARS
                              ? 'text-fc-error font-bold'
                              : evVal.valid
                                ? 'text-fc-success-ink'
                                : 'text-fc-muted'
                          }`}
                        >
                          {evVal.charCount}/{REMEDIATION_MAX_EVIDENCE_CHARS} ký tự ·{' '}
                          {evVal.wordCount}/{REMEDIATION_MIN_WORDS} từ
                        </span>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={draft.evidenceText}
                      onFocus={() => onActiveEvidenceTargetChange?.(task.itemId)}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [task.itemId]: {
                            ...draft,
                            evidenceText: e.target.value,
                          },
                        }))
                      }
                      placeholder='Trích dẫn 1–2 câu chứng minh trong bài đọc (tối đa 250 ký tự)...'
                      className={`w-full px-3 py-2 text-xs sm:text-sm bg-white border rounded-xl focus:outline-none focus:ring-2 ${
                        evVal.charCount > REMEDIATION_MAX_EVIDENCE_CHARS
                          ? 'border-fc-error focus:ring-fc-error'
                          : 'border-fc-control focus:ring-fc-primary'
                      }`}
                    />
                    {evVal.charCount > REMEDIATION_MAX_EVIDENCE_CHARS ? (
                      <div className="text-[11px] font-bold text-fc-error">
                        {evVal.message}
                      </div>
                    ) : null}
                  </div>

                  {/* Validation / Feedback Row + Check Button */}
                  <div className="space-y-2 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs min-w-0 flex-1">
                        {!canSubmitItem ? (
                          <span
                            className={
                              evVal.charCount > REMEDIATION_MAX_EVIDENCE_CHARS
                                ? 'text-fc-error font-semibold'
                                : 'text-fc-muted'
                            }
                          >
                            {evVal.charCount > REMEDIATION_MAX_EVIDENCE_CHARS
                              ? `Hãy rút gọn bằng chứng xuống ≤ ${REMEDIATION_MAX_EVIDENCE_CHARS} ký tự để tránh chép cả đoạn dài.`
                              : `Hãy nhập đủ ${REMEDIATION_MIN_CHARS}–${REMEDIATION_MAX_EVIDENCE_CHARS} ký tự và ít nhất ${REMEDIATION_MIN_WORDS} từ ở mỗi ô để kiểm tra.`}
                          </span>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        disabled={!canSubmitItem || saving}
                        onClick={() => void handleCheckItem(task)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 px-4 py-2 rounded-xl bg-fc-primary hover:bg-fc-hover text-white text-xs font-extrabold shadow-xs disabled:opacity-45 transition-all shrink-0"
                      >
                        {saving ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isPassed ? 'Cập nhật lại bài sửa' : 'Kiểm tra bài sửa'}
                        </span>
                      </button>
                    </div>

                    {fb ? (
                      <ReadingReflectionMatrixBadge
                        matrix={fb.matrix}
                        detail={fb.message}
                      />
                    ) : null}
                  </div>

                  {/* Side-by-side Comparison Box after student passes */}
                  {isPassed && (task.correction || task.evidence) ? (
                    <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs pt-2 border-t border-fc-success/30">
                      <div className="p-3 rounded-xl bg-white border border-fc-success/30 space-y-1">
                        <div className="font-extrabold text-fc-text">
                          Bài sửa của em:
                        </div>
                        {isWrongExtra ? (
                          <p className="text-fc-text">
                            <b>Sửa lại:</b> {savedItem?.correction_text}
                          </p>
                        ) : null}
                        <p className="text-fc-text italic">
                          <b>Bằng chứng:</b> &ldquo;{savedItem?.evidence_text}&rdquo;
                        </p>
                      </div>

                      <div className="p-3 rounded-xl bg-fc-success-bg/70 border border-fc-success/30 space-y-1 text-fc-success-ink">
                        <div className="font-extrabold text-fc-success-ink flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Đáp án mẫu đối chiếu:</span>
                        </div>
                        {isWrongExtra && task.correction ? (
                          <p>
                            <b>Sửa đúng:</b> {task.correction}
                          </p>
                        ) : null}
                        {task.evidence ? (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="italic">
                              <b>Bằng chứng gốc:</b> &ldquo;{task.evidence}&rdquo;
                            </p>
                            {onJumpToEvidence ? (
                              <button
                                type="button"
                                onClick={() => onJumpToEvidence(task.evidence!)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-fc-success-bg border border-fc-success/30 text-[11px] font-bold text-fc-success-ink shrink-0"
                              >
                                <MapPin className="w-3 h-3" />
                                <span>Xem trong truyện</span>
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
