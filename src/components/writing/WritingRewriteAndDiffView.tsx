import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CopyCheck,
  GitCompare,
  PenLine,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  PROGRESS_STATUS_META,
  StudentFeedbackNotificationRecord,
  WritingErrorTagRecord,
  WritingFlaggedSentenceFix,
  WritingSubmissionRecord,
  WritingTaskRecord,
} from '../../types';
import { writingService } from '../../services/modules/writingService';
import {
  countWritingWords,
  createEmptyTelemetry,
  evaluateAiIntegrityRisk,
  isBlockedBeforeInputType,
} from '../../utils/writingAntiCheat';
import { PedagogicalInkSpan } from '../ui/patterns';
import { getPedagogicalInkForIeltsTag } from '../../utils/xrayDiffHelper';
import {
  checkUnresolvedAnnotations,
  computeWordLevelDiff,
} from '../../utils/writingDiffEngine';
import { FeedbackReadTracker } from '../student/FeedbackReadTracker';

interface WritingRewriteAndDiffViewProps {
  task: WritingTaskRecord;
  submission: WritingSubmissionRecord;
  errorTags: WritingErrorTagRecord[];
  studentId: string;
  pinCode: string;
  viewerRole: 'student' | 'teacher';
  feedbackNotification?: StudentFeedbackNotificationRecord | null;
  onFeedbackReceiptUpdated?: (record: StudentFeedbackNotificationRecord) => void;
  onBack?: () => void;
  onRewriteSubmitted?: (updated: WritingSubmissionRecord) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const WritingRewriteAndDiffView: React.FC<
  WritingRewriteAndDiffViewProps
> = ({
  task,
  submission,
  errorTags,
  studentId,
  pinCode,
  viewerRole,
  feedbackNotification = null,
  onFeedbackReceiptUpdated,
  onBack,
  onRewriteSubmitted,
  onNotify,
}) => {
  const tagMap = useMemo(() => {
    const m = new Map<string, WritingErrorTagRecord>();
    for (const t of errorTags) {
      m.set(t.code.toUpperCase(), t);
    }
    return m;
  }, [errorTags]);

  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(
    submission.annotations[0]?.id ?? null
  );
  const [handDrawnInkMode, setHandDrawnInkMode] = useState(
    viewerRole === 'student'
  );
  const effectiveInkMode = viewerRole === 'student' ? true : handDrawnInkMode;

  // Rewrite editor state (when viewerRole === 'student' && submission.workflow_status === 'needs_redo')
  const isFlaggedOnlyMode = submission.assigned_rewrite_mode === 'flagged_only';
  const [draft2Text, setDraft2Text] = useState<string>(
    submission.draft2_text ?? ''
  );
  const [flaggedFixes, setFlaggedFixes] = useState<
    Record<string, string>
  >(() => {
    const init: Record<string, string> = {};
    for (const f of submission.flagged_sentence_fixes ?? []) {
      init[f.annotation_id] = f.revised_text;
    }
    return init;
  });
  const [submitting, setSubmitting] = useState(false);

  // Anti-paste counters for Draft 2
  const [blockedPasteCount, setBlockedPasteCount] = useState(0);
  const [keystrokes, setKeystrokes] = useState(0);
  const [backspaces, setBackspaces] = useState(0);
  const startedAtRef = useRef<number>(Date.now());

  const selectedAnnotation =
    submission.annotations.find((a) => a.id === selectedAnnId) ?? null;

  // Render Draft 1 text with inline colored annotations
  const renderedDraft1Paragraphs = useMemo(() => {
    const paragraphs = submission.draft1_text.split('\n');
    return paragraphs.map((pText, pIdx) => {
      const pAnns = submission.annotations
        .filter((a) => a.paragraph_idx === pIdx)
        .sort((a, b) => a.start_offset - b.start_offset);

      if (pAnns.length === 0) {
        return (
          <p key={pIdx} className="leading-relaxed">
            {pText || <span className="opacity-30">&nbsp;</span>}
          </p>
        );
      }

      const nodes: React.ReactNode[] = [];
      let cursor = 0;
      for (const ann of pAnns) {
        const s = Math.max(cursor, Math.min(pText.length, ann.start_offset));
        const e = Math.max(s, Math.min(pText.length, ann.end_offset));
        if (s > cursor) {
          nodes.push(
            <React.Fragment key={`t-${cursor}`}>
              {pText.slice(cursor, s)}
            </React.Fragment>
          );
        }
        const tag = tagMap.get(ann.tag_code.toUpperCase());
        const hex = tag?.color_hex ?? '#DC2626';
        const isSelected = ann.id === selectedAnnId;
        const snippet = pText.slice(s, e) || ann.selected_text;
        const inkStyle = getPedagogicalInkForIeltsTag(ann.tag_code, ann.must_fix);
        nodes.push(
          effectiveInkMode ? (
            <span key={ann.id} className="inline mx-0.5">
              <PedagogicalInkSpan
                style={inkStyle}
                color={hex}
                onClick={() => setSelectedAnnId(ann.id)}
                className={`${
                  isSelected ? 'bg-[var(--fc-study-mark)]/70 rounded font-semibold' : ''
                }`}
              >
                {snippet}
              </PedagogicalInkSpan>
              <sup
                style={{ color: hex }}
                className="ml-0.5 text-[10px] font-extrabold select-none"
              >
                [{ann.tag_code}]
              </sup>
            </span>
          ) : (
            <button
              key={ann.id}
              type="button"
              onClick={() => setSelectedAnnId(ann.id)}
              style={{
                backgroundColor: `${hex}22`,
                borderBottom: `2px solid ${hex}`,
              }}
              className={`inline text-left px-1 rounded mx-0.5 transition-all ${
                isSelected ? 'ring-2 ring-fc-rail font-semibold' : ''
              }`}
            >
              <span>{snippet}</span>
              <sup
                style={{ color: hex }}
                className="ml-0.5 text-[10px] font-extrabold"
              >
                [{ann.tag_code}]
              </sup>
            </button>
          )
        );
        cursor = e;
      }
      if (cursor < pText.length) {
        nodes.push(
          <React.Fragment key={`end-${cursor}`}>
            {pText.slice(cursor)}
          </React.Fragment>
        );
      }

      return (
        <p key={pIdx} className="leading-relaxed">
          {nodes}
        </p>
      );
    });
  }, [
    submission.draft1_text,
    submission.annotations,
    tagMap,
    selectedAnnId,
    effectiveInkMode,
  ]);

  const diffTokens = useMemo(() => {
    if (!submission.draft2_text) return [];
    return computeWordLevelDiff(submission.draft1_text, submission.draft2_text);
  }, [submission.draft1_text, submission.draft2_text]);

  const unresolvedMustFix = useMemo(() => {
    const compareText =
      viewerRole === 'student' && submission.workflow_status === 'needs_redo'
        ? draft2Text
        : submission.draft2_text ?? '';
    return checkUnresolvedAnnotations(
      submission.annotations,
      compareText,
      submission.flagged_sentence_fixes
    );
  }, [
    submission.annotations,
    submission.draft2_text,
    submission.flagged_sentence_fixes,
    submission.workflow_status,
    viewerRole,
    draft2Text,
  ]);

  const handleBlockedPasteNotice = () => {
    setBlockedPasteCount((c) => c + 1);
    onNotify?.(
      'Em hãy tự gõ câu bằng lời của mình để ghi nhớ cấu trúc sâu hơn nhé!',
      'info'
    );
  };

  const handleSubmitRewrite = async () => {
    const fixesArray: WritingFlaggedSentenceFix[] | null = isFlaggedOnlyMode
      ? submission.annotations
          .filter((a) => a.must_fix || a.comment)
          .map((a) => ({
            annotation_id: a.id,
            original_text: a.selected_text,
            revised_text: (flaggedFixes[a.id] ?? '').trim(),
          }))
      : null;

    const finalText = isFlaggedOnlyMode
      ? (fixesArray ?? [])
          .map((f) => `${f.original_text} -> ${f.revised_text}`)
          .join('\n')
      : draft2Text.trim();

    if (!finalText) {
      onNotify?.('Vui lòng nhập nội dung sửa lỗi trước khi nộp.', 'error');
      return;
    }

    const activeSec = Math.max(
      1,
      Math.round((Date.now() - startedAtRef.current) / 1000)
    );
    const editRatio =
      keystrokes > 0 ? Number((backspaces / keystrokes).toFixed(3)) : 0;
    const wc = countWritingWords(finalText);
    const baseTel = {
      ...createEmptyTelemetry(),
      active_typing_seconds: activeSec,
      total_keystrokes: keystrokes,
      backspace_delete_count: backspaces,
      edit_ratio: editRatio,
      blocked_paste_count: blockedPasteCount,
    };
    const risk = evaluateAiIntegrityRisk(baseTel, wc);

    setSubmitting(true);
    try {
      const updated = await writingService.submitRewrite({
        pinCode,
        taskId: task.id,
        studentId,
        existingSubmission: submission,
        draft2Text: finalText,
        draft2WordCount: wc,
        flaggedSentenceFixes: fixesArray,
        telemetry: { ...baseTel, ...risk },
      });
      onNotify?.('Đã nộp Bản viết lại cho Giáo viên chấm hoàn tất!', 'success');
      onRewriteSubmitted?.(updated);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể nộp bản viết lại.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const scores = submission.criteria_scores ?? {};
  const statusMeta = PROGRESS_STATUS_META[submission.workflow_status];
  const draft2Wc = countWritingWords(draft2Text);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="min-h-[40px] shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-fc-workspace text-fc-text hover:bg-fc-divider"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Quay lại</span>
            </button>
          )}
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-[var(--fc-ui-text)]">
              {task.title}
            </h2>
            <div className="flex flex-wrap items-center gap-2 mt-1 text-xs">
              <span
                className={`px-2.5 py-0.5 rounded-full border font-bold ${statusMeta.badgeClass}`}
              >
                {statusMeta.label}
              </span>
              {typeof scores.overall_band === 'number' && scores.overall_band > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-study-primary)] text-white font-extrabold">
                  Overall Band {scores.overall_band.toFixed(1)}
                </span>
              )}
              {typeof scores.scale_10_score === 'number' && (
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-study-success)] text-white font-extrabold">
                  {scores.scale_10_score.toFixed(2)} / 10
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Criteria Scores & Error Tag Counts */}
      {(submission.graded_at ||
        submission.teacher_overall_feedback?.trim() ||
        submission.teacher_final_comment?.trim()) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wide text-fc-muted">
              Bảng điểm tiêu chí IELTS
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
              {(
                [
                  ['Task Response', scores.task_achievement],
                  ['Coherence', scores.coherence_cohesion],
                  ['Lexical', scores.lexical_resource],
                  ['Grammar', scores.grammar_accuracy],
                ] as const
              ).map(([lbl, val]) => (
                <div
                  key={lbl}
                  className="p-2.5 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]"
                >
                  <div className="text-[11px] text-fc-muted">{lbl}</div>
                  <div className="text-lg font-extrabold text-[var(--fc-study-primary)] mt-0.5 tabular-nums">
                    {typeof val === 'number' ? val.toFixed(1) : '—'}
                  </div>
                </div>
              ))}
            </div>
            {submission.teacher_overall_feedback && (
              <div className="p-3 rounded-xl bg-[var(--fc-study-selected)]/70 border border-[var(--fc-study-selected-border)] text-xs text-fc-text whitespace-pre-line">
                <b>Nhận xét chung của Giáo viên:</b>{' '}
                {submission.teacher_overall_feedback}
              </div>
            )}
            {submission.teacher_final_comment?.trim() ? (
              <div className="p-3 rounded-xl bg-[var(--fc-study-success-bg)]/70 border border-[var(--fc-study-success)]/25 text-xs text-fc-success-ink whitespace-pre-line">
                <b>Nhận xét tổng kết cuối bài:</b>{' '}
                {submission.teacher_final_comment}
              </div>
            ) : null}
            {viewerRole === 'student' && (
              <FeedbackReadTracker
                studentId={studentId}
                moduleType="writing"
                sourceId={submission.id}
                notification={feedbackNotification}
                onUpdated={onFeedbackReceiptUpdated}
                onNotify={onNotify}
              />
            )}
          </div>

          <div className="lg:col-span-6 bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wide text-fc-muted">
              Thống kê lỗi theo 7 Mã màu
            </div>
            <div className="flex flex-wrap gap-2">
              {errorTags.map((tag) => {
                const cnt = submission.error_summary_counts?.[tag.code] ?? 0;
                return (
                  <div
                    key={tag.code}
                    style={{ borderColor: tag.color_hex }}
                    className="px-3 py-1.5 rounded-xl border bg-white text-xs flex items-center gap-1.5"
                  >
                    <span
                      style={{ backgroundColor: tag.color_hex }}
                      className="px-1.5 py-0.5 rounded text-[10px] font-extrabold text-white"
                    >
                      {tag.code}
                    </span>
                    <span className="font-medium text-fc-text">{tag.label}:</span>
                    <b className="text-[var(--fc-ui-text)] tabular-nums">{cnt}</b>
                  </div>
                );
              })}
            </div>
            {submission.sample_upgrade_text && (
              <div className="p-3 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-xs text-fc-success-ink whitespace-pre-line">
                <div className="font-bold flex items-center gap-1 mb-1">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--fc-study-success)]" />
                  Đoạn mẫu nâng cấp từ Giáo viên:
                </div>
                {submission.sample_upgrade_text}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Interactive Colored Annotations on Draft 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fc-divider pb-2">
            <h3 className="text-sm font-bold text-[var(--fc-ui-text)]">
              Bài gốc Bản 1 (Bấm vào chỗ tô màu để xem góp ý)
            </h3>
            <div className="flex items-center gap-2">
              {viewerRole !== 'student' ? (
                <button
                  type="button"
                  onClick={() => setHandDrawnInkMode((v) => !v)}
                  aria-pressed={handDrawnInkMode}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-bold border transition-all ${
                    handDrawnInkMode
                      ? 'bg-[var(--fc-ui-primary)] text-white border-[var(--fc-ui-primary)]'
                      : 'bg-white text-[var(--fc-ui-text)] border-[var(--fc-study-control)] hover:border-[var(--fc-ui-primary)]'
                  }`}
                >
                  <PenLine className="w-3 h-3" />
                  <span>Bút mực chấm tay</span>
                </button>
              ) : null}
              <span className="text-xs text-fc-muted">
                {submission.draft1_word_count} từ • {submission.annotations.length} nhận xét
              </span>
            </div>
          </div>
          <div className="text-sm text-fc-text space-y-3">
            {renderedDraft1Paragraphs}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[var(--fc-ui-text)] border-b border-fc-divider pb-2">
            Chi tiết nhận xét lỗi
          </h3>
          {selectedAnnotation ? (
            (() => {
              const tag = tagMap.get(selectedAnnotation.tag_code.toUpperCase());
              const hex = tag?.color_hex ?? '#DC2626';
              return (
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span
                      style={{ backgroundColor: hex }}
                      className="px-2.5 py-0.5 rounded-full text-white font-bold"
                    >
                      {selectedAnnotation.tag_code} · {tag?.label ?? ''}
                    </span>
                    {selectedAnnotation.must_fix && (
                      <span className="px-2 py-0.5 rounded bg-fc-error-bg text-[var(--fc-study-error)] font-bold">
                        Bắt buộc sửa
                      </span>
                    )}
                  </div>
                  <div className="p-2.5 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] italic text-fc-text">
                    "{selectedAnnotation.selected_text}"
                  </div>
                  <div className="text-fc-text leading-relaxed">
                    <b>Nhận xét:</b> {selectedAnnotation.comment}
                  </div>
                  {selectedAnnotation.better_suggestion && (
                    <div className="p-3 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-fc-success-ink">
                      <b>Đề xuất viết tốt hơn:</b>{' '}
                      {selectedAnnotation.better_suggestion}
                    </div>
                  )}
                </div>
              );
            })()
          ) : (
            <p className="text-xs text-fc-muted">
              Bấm vào bất kỳ cụm từ nào được tô màu trong bài gốc bên trái để xem chi tiết sửa lỗi.
            </p>
          )}
        </div>
      </div>

      {/* Student Rewrite Workspace (when needs_redo) */}
      {viewerRole === 'student' && submission.workflow_status === 'needs_redo' && (
        <div className="bg-white border-2 border-fc-error/30 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-fc-error flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-fc-error" />
                <span>
                  {isFlaggedOnlyMode
                    ? 'Sửa lại các câu/cụm bị gắn cờ lỗi'
                    : 'Viết lại toàn bài (Draft 2)'}
                </span>
              </h3>
              <p className="text-xs text-fc-muted mt-0.5">
                {task.strict_no_paste
                  ? 'Hệ thống vẫn khóa Paste văn bản từ ngoài để đảm bảo em tự chỉnh sửa.'
                  : 'Hãy rà soát kỹ các lỗi màu đỏ và sửa lại cho tự nhiên.'}
              </p>
            </div>

            {!isFlaggedOnlyMode && task.allow_prefill_draft1_on_rewrite && (
              <button
                type="button"
                onClick={() => {
                  setDraft2Text(submission.draft1_text);
                  onNotify?.('Đã đưa bài gốc Bản 1 xuống khung sửa!', 'info');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] hover:bg-fc-selected"
              >
                <CopyCheck className="w-4 h-4" />
                <span>Đưa bài gốc Bản 1 xuống khung sửa</span>
              </button>
            )}
          </div>

          {isFlaggedOnlyMode ? (
            <div className="space-y-3">
              {submission.annotations.map((ann, idx) => (
                <div
                  key={ann.id}
                  className="p-3.5 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] space-y-2 text-xs"
                >
                  <div className="font-bold text-fc-text">
                    Lỗi #{idx + 1} [{ann.tag_code}]: "{ann.selected_text}"
                  </div>
                  <div className="text-fc-muted">{ann.comment}</div>
                  {ann.better_suggestion && (
                    <div className="text-[var(--fc-study-success-ink)]">
                      Gợi ý: <i>{ann.better_suggestion}</i>
                    </div>
                  )}
                  <input
                    type="text"
                    value={flaggedFixes[ann.id] ?? ''}
                    onPaste={(e) => {
                      if (task.strict_no_paste) {
                        e.preventDefault();
                        handleBlockedPasteNotice();
                      }
                    }}
                    onChange={(e) => {
                      setKeystrokes((k) => k + 1);
                      setFlaggedFixes((prev) => ({
                        ...prev,
                        [ann.id]: e.target.value,
                      }));
                    }}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Nhập câu/cụm em đã viết lại tại đây..."
                    className="w-full px-3 py-2 text-sm bg-white border border-[var(--fc-study-control)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-fc-muted">
                <span className="font-medium text-fc-muted">
                  Bản viết lại của em
                </span>
                <span className="font-bold text-fc-text tabular-nums">
                  {draft2Wc} từ
                </span>
              </div>
              <textarea
                rows={12}
                value={draft2Text}
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="off"
                data-gramm="false"
                data-gramm_editor="false"
                data-enable-grammarly="false"
                onPaste={(e) => {
                  if (task.strict_no_paste) {
                    e.preventDefault();
                    handleBlockedPasteNotice();
                  }
                }}
                onDrop={(e) => {
                  if (task.strict_no_paste) {
                    e.preventDefault();
                    handleBlockedPasteNotice();
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Backspace' || e.key === 'Delete') {
                    setBackspaces((b) => b + 1);
                  }
                }}
                onBeforeInput={(e) => {
                  if (!task.strict_no_paste) return;
                  const nativeEvt = e.nativeEvent as InputEvent;
                  if (isBlockedBeforeInputType(nativeEvt?.inputType)) {
                    e.preventDefault();
                    handleBlockedPasteNotice();
                  }
                }}
                onChange={(e) => {
                  setKeystrokes((k) => k + 1);
                  setDraft2Text(e.target.value);
                }}
                placeholder="Sửa bài hoặc viết lại Bản 2 tại đây..."
                className="w-full px-4 py-3 text-sm leading-relaxed border border-[var(--fc-study-control)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
              />
            </div>
          )}

          {unresolvedMustFix.length > 0 && (
            <div className="p-3 rounded-xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 text-xs text-[var(--fc-study-pending)] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-[var(--fc-study-pending)] shrink-0 mt-0.5" />
              <div>
                <b>Lưu ý:</b> Còn {unresolvedMustFix.length} chỗ giáo viên đánh dấu{' '}
                <b>Bắt buộc sửa</b> vẫn xuất hiện nguyên văn trong bài sửa:{' '}
                {unresolvedMustFix.map((u) => `"${u.selected_text}"`).join(', ')}.
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmitRewrite}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] disabled:opacity-50 text-white text-sm font-bold"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? 'Đang gửi...' : 'Nộp Bản viết lại (Draft 2)'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Side-by-Side Diff Viewer (Draft 1 vs Draft 2) */}
      {submission.draft2_text && (
        <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fc-divider pb-3">
            <div className="flex items-center gap-2">
              <GitCompare className="w-4 h-4 text-[var(--fc-study-primary)]" />
              <h3 className="text-sm sm:text-base font-extrabold text-[var(--fc-ui-text)]">
                Đối chiếu Song song: Bản 1 vs Bản viết lại (Draft 2)
              </h3>
            </div>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1 text-[var(--fc-study-error)]">
                <span className="px-1.5 py-0.5 rounded bg-fc-error-bg line-through">
                  đã xóa/sửa
                </span>
              </span>
              <span className="inline-flex items-center gap-1 text-[var(--fc-study-success-ink)]">
                <span className="px-1.5 py-0.5 rounded bg-[var(--fc-study-success-bg)] font-semibold">
                  viết mới
                </span>
              </span>
            </div>
          </div>

          {submission.draft2_telemetry &&
            submission.draft2_telemetry.ai_risk_level !== 'low' && (
              <div className="p-3 rounded-xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 text-xs text-[var(--fc-study-pending)] flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[var(--fc-study-pending)] shrink-0" />
                <span>
                  Bản 2 ghi nhận: {submission.draft2_telemetry.ai_risk_reasons.join(' ')}
                </span>
              </div>
            )}

          {unresolvedMustFix.length > 0 ? (
            <div className="p-3 rounded-xl bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-xs text-fc-error">
              <b>Cảnh báo lỗi chưa sửa:</b> Có {unresolvedMustFix.length} cụm đánh dấu{' '}
              <i>Bắt buộc sửa</i> từ Bản 1 chưa thay đổi trong Bản 2:{' '}
              {unresolvedMustFix.map((u) => `"${u.selected_text}"`).join(', ')}.
            </div>
          ) : (
            <div className="p-2.5 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-xs text-[var(--fc-study-success-ink)] flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Tất cả các chỗ Bắt buộc sửa đều đã được chỉnh lại trong Bản 2!</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/70 space-y-2">
              <div className="text-xs font-bold text-fc-muted">
                Bản 1 ({submission.draft1_word_count} từ)
              </div>
              <div className="text-sm text-fc-text whitespace-pre-line leading-relaxed">
                {submission.draft1_text}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)]/20 space-y-2">
              <div className="text-xs font-bold text-[var(--fc-study-success-ink)]">
                Bản viết lại — Diff từng từ ({submission.draft2_word_count ?? 0} từ)
              </div>
              <div className="text-sm text-[var(--fc-ui-text)] whitespace-pre-line leading-relaxed">
                {diffTokens.map((tok, idx) =>
                  tok.type === 'delete' ? (
                    <span
                      key={idx}
                      className="bg-fc-error-bg text-[var(--fc-study-error)] line-through px-0.5 rounded"
                    >
                      {tok.value}
                    </span>
                  ) : tok.type === 'insert' ? (
                    <span
                      key={idx}
                      className="bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] font-semibold px-0.5 rounded"
                    >
                      {tok.value}
                    </span>
                  ) : (
                    <React.Fragment key={idx}>{tok.value}</React.Fragment>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
