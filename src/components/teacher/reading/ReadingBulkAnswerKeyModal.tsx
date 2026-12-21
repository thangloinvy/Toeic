import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  Key,
  Layers,
  Loader2,
  RotateCcw,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { ImportJobProgress, type ImportJobState } from '../../ui/ImportJobProgress';
import { Modal } from '../../ui/Modal';
import {
  focusImportField, importAnswerText, ImportAnswerComparison, ImportIssueSummary,
} from '../../ui/BulkImportReview';
import { dataService } from '../../../services/dataService';
import type {
  BulkApplyReadingAnswerKeyItemInput,
  BulkApplyReadingAnswerKeyResult,
} from '../../../services/domains/readingDomain';
import {
  READING_CATEGORY_LABELS,
  ReadingAnswerKey,
  ReadingActivityRecord,
  ReadingBookRecord,
  ReadingSectionRecord,
} from '../../../types/reading';
import {
  ReadingAnswerKeyPreviewMatch,
  SAMPLE_READING_ANSWER_KEY,
  buildScaffoldForAnswerKeyBlock,
  matchParsedAnswerKeysToBook,
  parseReadingBulkAnswerKey,
  remapParsedAnswerKeyForActivity,
} from '../../../utils/readingBulkAnswerKeyParser';

interface ReadingBulkAnswerKeyPanelProps {
  active: boolean;
  onClose?: () => void;
  onApplyingChange?: (active: boolean) => void;
  book: ReadingBookRecord;
  sections: ReadingSectionRecord[];
  activities: ReadingActivityRecord[];
  onApplied: (result: BulkApplyReadingAnswerKeyResult) => Promise<void> | void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

interface ReadingBulkAnswerKeyModalProps {
  open: boolean;
  onClose: () => void;
  book: ReadingBookRecord;
  sections: ReadingSectionRecord[];
  activities: ReadingActivityRecord[];
  onApplied: (result: BulkApplyReadingAnswerKeyResult) => Promise<void> | void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

interface PreviewRowOverride {
  action: 'update_existing' | 'scaffold_new' | 'skip';
  targetSectionId: string | null;
  targetActivityId: string | null;
  gradingMode: 'auto' | 'manual';
  allowStudentReference: boolean;
}

function summarizeAnswerKeyPreview(match: ReadingAnswerKeyPreviewMatch, effectiveMode: 'auto' | 'manual', mappedAnswerKey: ReadingAnswerKey): string {
  if (effectiveMode === 'manual') {
    const refCount = match.block.possibleAnswers?.answers?.length ?? 0;
    if (refCount > 0) {
      return `GV tự chấm • Kèm ${refCount} gợi ý Possible answers`;
    }
    if (match.block.teacherReference) {
      return `GV tự chấm • Có ghi chú tham khảo`;
    }
    return `GV tự chấm (Students' own answers)`;
  }
  if (Array.isArray(mappedAnswerKey)) {
    return `[${mappedAnswerKey.slice(0, 6).join(', ')}${mappedAnswerKey.length > 6 ? ', …' : ''}]`;
  }
  if (mappedAnswerKey && typeof mappedAnswerKey === 'object') {
    const entries = Object.entries(mappedAnswerKey);
    const preview = entries
      .slice(0, 4)
      .map(([k, v]) => `${k}: ${String(v)}`)
      .join(' · ');
    return entries.length > 4 ? `${preview} (+${entries.length - 4})` : preview || 'Đáp án auto';
  }
  return 'Chưa có key';
}

export const ReadingBulkAnswerKeyPanel: React.FC<ReadingBulkAnswerKeyPanelProps> = ({
  active,
  onClose,
  onApplyingChange,
  book,
  sections,
  activities,
  onApplied,
  onNotify,
}) => {
  const [step, setStep] = useState<'input' | 'preview'>('input');
  const [rawText, setRawText] = useState('');
  const [regradeAuto, setRegradeAuto] = useState(true);
  const [globalAllowStudentRef, setGlobalAllowStudentRef] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, PreviewRowOverride>>({});
  const [applying, setApplying] = useState(false);
  const [applyJob, setApplyJob] = useState<ImportJobState | null>(null);
  const [needsApplyCheck, setNeedsApplyCheck] = useState(false);
  const writeLock = useRef(false);
  const fieldPrefix = useId();
  const sourceId = fieldPrefix + '-source';
  const jobId = fieldPrefix + '-job';
  const [comparison, setComparison] = useState<string | null>(null);
  const editSource = () => {
    setStep('input');
    focusImportField(sourceId);
  };

  const bookSections = useMemo(
    () =>
      sections
        .filter((s) => s.book_id === book.id)
        .sort((a, b) => a.sort_order - b.sort_order),
    [sections, book.id]
  );

  const bookActivities = useMemo(() => {
    const secSet = new Set(bookSections.map((s) => s.id));
    return activities
      .filter((a) => secSet.has(a.section_id))
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [activities, bookSections]);

  const parsed = useMemo(() => parseReadingBulkAnswerKey(rawText), [rawText]);

  const previewMatches = useMemo(() => {
    if (!parsed.blocks.length) return [];
    return matchParsedAnswerKeysToBook(parsed.blocks, bookSections, bookActivities);
  }, [parsed.blocks, bookSections, bookActivities]);

  useEffect(() => {
    if (!active && !writeLock.current) {
      setStep('input');
      setApplying(false);
      setApplyJob(null);
      setNeedsApplyCheck(false);
      setComparison(null);
    }
  }, [active]);

  useEffect(() => {
    const next: Record<string, PreviewRowOverride> = {};
    for (const m of previewMatches) {
      next[m.block.id] = {
        action: m.action,
        targetSectionId: m.matchedSection?.id ?? null,
        targetActivityId: m.matchedActivity?.id ?? null,
        gradingMode: m.effectiveGradingMode,
        allowStudentReference: globalAllowStudentRef,
      };
    }
    setOverrides(next);
  }, [previewMatches, globalAllowStudentRef]);

  const updateRowOverride = (blockId: string, patch: Partial<PreviewRowOverride>) => {
    setOverrides((prev) => {
      const current = prev[blockId];
      if (!current) return prev;
      return {
        ...prev,
        [blockId]: { ...current, ...patch },
      };
    });
  };

  // The comparison renders the same key chosen for the write.
  const rows = useMemo(() => previewMatches.map((m) => {
    const ov = overrides[m.block.id];
    const action = ov?.action ?? m.action;
    const gMode = ov?.gradingMode ?? m.effectiveGradingMode;
    const targetSecId = ov ? ov.targetSectionId : m.matchedSection?.id ?? null;
    const targetActId = ov ? ov.targetActivityId : m.matchedActivity?.id ?? null;
    const targetAct = action === 'update_existing' ? bookActivities.find(a => a.id === targetActId) ?? null : null;
    const effectiveAction = action === 'update_existing' && !targetAct ? 'scaffold_new' : action;
    const scaffold = buildScaffoldForAnswerKeyBlock(m.block, gMode);
    const { mappedAnswerKey } = remapParsedAnswerKeyForActivity(m.block, targetAct, gMode);
    const plannedKey = gMode === 'manual' ? null : effectiveAction === 'scaffold_new' ? scaffold.answerKey : mappedAnswerKey;
    return { m, ov, action, gMode, targetSecId, targetActId, targetAct, effectiveAction, scaffold, plannedKey };
  }), [previewMatches, overrides, bookActivities]);

  const previewIssues = rows.flatMap(({ m, action, targetAct, gMode, plannedKey }) => {
    if (action === 'skip') return [];
    const { id, title, warnings } = m.block;
    const messages = [...warnings];
    if (action === 'update_existing' && !targetAct) messages.push('Chưa chọn bài có sẵn; sẽ tạo bài mới nếu áp dụng như hiện tại.');
    if (gMode === 'auto' && plannedKey == null) messages.push('Bản xem trước chưa có đáp án tự chấm.');
    const field = action === 'update_existing' ? 'activity' : 'action';
    return messages.length ? [{ id, message: title + ': ' + messages.join(' · '), targetId: fieldPrefix + '-' + id + '-' + field }] : [];
  });

  const stats = useMemo(() => {
    let updateCount = 0, scaffoldCount = 0, skipCount = 0, manualCount = 0, autoCount = 0;
    for (const row of rows) {
      if (row.effectiveAction === 'skip') { skipCount += 1; continue; }
      if (row.effectiveAction === 'update_existing') updateCount += 1;
      else scaffoldCount += 1;
      if (row.gMode === 'manual') manualCount += 1;
      else autoCount += 1;
    }
    return { updateCount, scaffoldCount, skipCount, manualCount, autoCount };
  }, [rows]);

  const handleApply = async () => {
    if (previewMatches.length === 0 || needsApplyCheck || writeLock.current) return;
    writeLock.current = true;
    setApplying(true);
    onApplyingChange?.(true);
    focusImportField(jobId);
    const total = stats.updateCount + stats.scaffoldCount;
    setApplyJob({ stage: 'writing', message: 'Đang áp dụng ' + total + ' khối đáp án…' });
    let applied = false;
    try {
      const items: BulkApplyReadingAnswerKeyItemInput[] = rows.map(({
        m, ov, gMode, targetSecId, targetAct, effectiveAction, scaffold, plannedKey,
      }) => {
        return {
          action: effectiveAction,
          target_section_id: targetSecId,
          target_activity_id: effectiveAction === 'update_existing' ? targetAct?.id ?? null : null,
          new_section_title: m.block.sectionGroupTitle,
          new_section_category: m.block.sectionCategory,
          title: m.block.title,
          instruction: m.block.instruction,
          activity_type:
            effectiveAction === 'update_existing' && targetAct
              ? targetAct.activity_type
              : scaffold.activityType,
          grading_mode: gMode,
          payload:
            effectiveAction === 'scaffold_new' ? scaffold.payload : undefined,
          answer_key: plannedKey,
          item_explanations: m.block.itemExplanations ?? {},
          possible_answers: m.block.possibleAnswers ?? null,
          teacher_reference: m.block.teacherReference ?? null,
          allow_student_reference: Boolean(ov?.allowStudentReference),
        };
      });

      const result = await dataService.bulkApplyReadingAnswerKeys({
        bookId: book.id,
        items,
        regradeAuto,
      });

      applied = true;
      setApplyJob({ stage: 'refresh', message: 'Đã áp dụng đáp án. Đang cập nhật danh sách…' });
      await onApplied(result);
      setApplyJob(null);
      onNotify(
        `Đã áp dụng thành công: cập nhật ${result.updated_count} bài, tạo mới ${result.created_sections_count} mục / ${result.created_activities_count} bài, chấm lại ${result.regraded_submissions_count} bài nộp!`,
        'success'
      );
      onClose?.();
    } catch (err) {
      setNeedsApplyCheck(true);
      const message = err instanceof Error ? err.message : 'Không thể hoàn tất thao tác.';
      setApplyJob({ stage: 'failed',
        message: applied ? 'Đã áp dụng đáp án. Chưa cập nhật được danh sách.' : 'Chưa xác nhận được kết quả áp dụng đáp án.',
        detail: message + (applied ? ' · Đóng rồi làm mới danh sách; không áp dụng lại.'
          : ' · Kiểm tra đáp án trong sách trước khi áp dụng lại để tránh thao tác trùng.'),
      });
    } finally {
      writeLock.current = false;
      setApplying(false);
      onApplyingChange?.(false);
    }
  };

  return (
      <div className="space-y-4">
        {/* Step Indicator */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--fc-ui-divider)]">
          <div className="flex items-center gap-2 text-xs font-bold">
            <span
              className={`px-2.5 py-1 rounded-full ${
                step === 'input'
                  ? 'bg-[var(--fc-study-primary)] text-white'
                  : 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]'
              }`}
            >
              1. Dán Answer Key (Markdown / Word)
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-fc-muted" />
            <span
              className={`px-2.5 py-1 rounded-full ${
                step === 'preview'
                  ? 'bg-[var(--fc-study-primary)] text-white'
                  : 'bg-fc-workspace text-fc-muted'
              }`}
            >
              2. Xem trước ánh xạ &amp; Auto-Scaffold
            </span>
          </div>

          {step === 'preview' ? (
            <button
              type="button"
              onClick={editSource}
              disabled={applying}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--fc-ui-divider)] bg-white hover:bg-[var(--fc-study-workspace)] text-xs font-semibold text-fc-text"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Quay lại sửa văn bản</span>
            </button>
          ) : null}
        </div>

        {step === 'input' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs sm:text-sm text-fc-muted">
                Dán nguyên văn Answer Key của sách Graded Readers (hỗ trợ{' '}
                <code>#</code>, <code>##</code>, <code>**CHAPTER 1 ...**</code>,{' '}
                <code>Students&rsquo; own answers</code>, <code>Possible answers:</code>,{' '}
                <code>True/False</code> kèm giải thích ngoặc đơn, nối <code>1 e</code>,{' '}
                điền từ…).
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRawText(SAMPLE_READING_ANSWER_KEY)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-study-pending-bg)] hover:bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-xs font-bold text-[var(--fc-study-pending)]"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Chèn mẫu thử</span>
                </button>
                {rawText.trim() ? (
                  <button
                    type="button"
                    onClick={() => setRawText('')}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] text-xs font-semibold text-fc-muted hover:bg-[var(--fc-study-workspace)]"
                  >
                    Xóa
                  </button>
                ) : null}
              </div>
            </div>

            <textarea
              id={sourceId} aria-label="Văn bản Answer Key gốc"
              rows={15}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`# BEYOND THE STORY\n\n**READ & RESEARCH** ...\nStudents’ own answers\n\n## Chapter Check\n**CHAPTER 1 Are the sentences true or false?**\n1 true\n2 false (She could not see ...) ...`}
              className="w-full px-3.5 py-3 text-xs sm:text-sm font-mono bg-[var(--fc-study-workspace)] border border-fc-control rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
            />

            {rawText.trim() && parsed.globalWarnings.length > 0 ? (
              <ImportIssueSummary issues={parsed.globalWarnings.map((message, idx) => ({
                id: String(idx), message, targetId: sourceId,
              }))} />
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs text-fc-muted flex items-center gap-2">
                <FileText className="w-4 h-4 text-[var(--fc-study-primary)]" />
                {parsed.blocks.length > 0 ? (
                  <span>
                    Nhận diện sẵn{' '}
                    <b className="text-[var(--fc-study-primary)]">{parsed.blocks.length}</b> khối
                    bài tập / chương
                    {parsed.bookTitle ? (
                      <>
                        {' '}
                        (tựa đầu mục: <b>{parsed.bookTitle}</b>)
                      </>
                    ) : null}
                    .
                  </span>
                ) : (
                  <span>Hãy dán nội dung Answer Key hoặc bấm &ldquo;Chèn mẫu thử&rdquo;.</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {onClose ? (
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={applying}
                    className="px-4 py-2 rounded-xl border border-[var(--fc-ui-divider)] text-xs font-semibold text-fc-muted hover:bg-[var(--fc-study-workspace)]"
                  >
                    Đóng
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={parsed.blocks.length === 0}
                  onClick={() => setStep('preview')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs sm:text-sm font-bold disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Phân tích &amp; Xem trước ({parsed.blocks.length})</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <fieldset disabled={applying} className="min-w-0 space-y-4">
            {/* Global stats + checkboxes */}
            <div className="bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-xl p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-full bg-fc-selected text-[var(--fc-ui-text)] font-bold">
                  Cập nhật bài có sẵn: {stats.updateCount}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-fc-selected text-fc-pressed font-bold">
                  Auto-Scaffold bài mới: {stats.scaffoldCount}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] font-bold">
                  Tự động chấm (Auto): {stats.autoCount}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] font-bold">
                  GV tự chấm (Manual): {stats.manualCount}
                </span>
                {stats.skipCount > 0 ? (
                  <span className="px-2.5 py-1 rounded-full bg-fc-divider text-fc-text font-semibold">
                    Bỏ qua: {stats.skipCount}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-3 text-xs text-fc-text pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={regradeAuto}
                    onChange={(e) => setRegradeAuto(e.target.checked)}
                    className="rounded border-fc-control text-[var(--fc-study-primary)]"
                  />
                  <span>
                    Chấm lại phần Tự động cho các bài học sinh đã nộp (giữ nguyên điểm/nhận xét GV đã chấm tự luận)
                  </span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={globalAllowStudentRef}
                    onChange={(e) => setGlobalAllowStudentRef(e.target.checked)}
                    className="rounded border-fc-control text-[var(--fc-study-primary)]"
                  />
                  <span>Cho HS xem gợi ý Possible answers ngay sau khi nộp</span>
                </label>
              </div>
            </div>

            <ImportIssueSummary issues={[
              ...parsed.globalWarnings.map((message, index) => ({
                id: 'source-' + index, message, targetId: sourceId, onJump: () => setStep('input'),
              })),
              ...previewIssues,
            ]} />

            {/* Preview Mapping Rows */}
            <div className="max-h-[52vh] overflow-y-auto space-y-2.5 pr-1">
              {rows.map(({ m, action, gMode, targetAct, targetSecId, targetActId, effectiveAction, plannedKey }) => {
                const secActivities = targetSecId ? bookActivities.filter(a => a.section_id === targetSecId) : bookActivities;
                const hasCandidateAuto = Boolean(m.block.candidateAutoAnswerKey);
                const answerSummary = summarizeAnswerKeyPreview(m, gMode, plannedKey);
                const expCount = Object.keys(m.block.itemExplanations ?? {}).length;

                return (
                  <div
                    key={m.block.id}
                    className={`rounded-xl border p-3.5 space-y-2.5 transition-all ${
                      action === 'skip'
                        ? 'bg-[var(--fc-study-workspace)] border-[var(--fc-ui-divider)] opacity-60'
                        : action === 'update_existing'
                          ? 'bg-white border-[var(--fc-study-success)]/25'
                          : 'bg-fc-selected/40 border-fc-selected-border'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-fc-workspace text-fc-text">
                            {m.block.sectionGroupTitle}
                          </span>
                          <span className="text-xs font-extrabold text-[var(--fc-ui-text)]">
                            {m.block.title}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)]">
                            {m.block.detectedPattern} →{' '}
                            {action === 'update_existing' && targetAct
                              ? targetAct.activity_type
                              : m.scaffoldActivityType}
                          </span>
                          {expCount > 0 ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]">
                              +{expCount} giải thích ngoặc đơn
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-fc-muted line-clamp-2">
                          {m.block.instruction}
                        </p>
                      </div>

                      {/* Mode Toggle: GV tự chấm <-> Tự động chấm */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={action === 'skip' || (m.block.detectedPattern === 'manual_open' && !hasCandidateAuto)}
                          onClick={() =>
                            updateRowOverride(m.block.id, {
                              gradingMode: gMode === 'manual' ? 'auto' : 'manual',
                            })
                          }
                          title={
                            hasCandidateAuto
                              ? 'Đổi nhanh giữa GV tự chấm và Tự động chấm (dùng gợi ý ngoặc đơn)'
                              : 'Chuyển chế độ chấm cho khối này'
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                            gMode === 'manual'
                              ? 'bg-[var(--fc-study-pending-bg)] border-[var(--fc-study-pending)]/30 text-[var(--fc-study-pending)]'
                              : 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/35 text-[var(--fc-study-success-ink)]'
                          } disabled:opacity-60`}
                        >
                          {gMode === 'manual'
                            ? 'GV tự chấm (Manual)'
                            : 'Tự động chấm (Auto)'}
                          {hasCandidateAuto ? ' ⇄' : ''}
                        </button>
                      </div>
                    </div>

                    {/* Extracted answer preview */}
                    <div className="text-xs bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-lg px-2.5 py-1.5 text-fc-text flex flex-wrap items-center justify-between gap-2">
                      <span className="truncate font-medium">
                        <Key className="w-3.5 h-3.5 inline mr-1 text-[var(--fc-study-primary)]" />
                        {answerSummary}
                      </span>
                      <span className="text-[11px] text-fc-muted">{m.matchReason}</span>
                    </div>

                    {action !== 'skip' ? (
                      <div className="min-w-0">
                        <button type="button" className="fc-link px-1 text-xs font-bold"
                          aria-expanded={comparison === m.block.id} onClick={() => setComparison(value => value === m.block.id ? null : m.block.id)}>
                          {comparison === m.block.id ? 'Ẩn đối chiếu đáp án' : 'Đối chiếu đáp án với nguồn'}
                        </button>
                        {comparison === m.block.id ? (
                          <ImportAnswerComparison source={m.block.rawText} sourceLabel="Khối Answer Key gốc"
                            result={importAnswerText(plannedKey)}
                            note={effectiveAction === 'scaffold_new' ? 'Đây là đáp án dự kiến cho bài mới.'
                              : 'Đây là đáp án dự kiến sau khi ánh xạ sang các mục của bài hiện có.'} />
                        ) : null}
                      </div>
                    ) : null}

                    {/* Target Mapping Controls */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center text-xs">
                      <div className="md:col-span-3">
                        <select
                          id={fieldPrefix + '-' + m.block.id + '-action'} aria-label={'Cách áp dụng ' + m.block.title}
                          value={action}
                          onChange={(e) => {
                            const nextAction = e.target.value as PreviewRowOverride['action'];
                            updateRowOverride(m.block.id, { action: nextAction });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-white font-semibold text-fc-text"
                        >
                          <option value="update_existing" disabled={bookActivities.length === 0}>
                            Mode A: Cập nhật bài có sẵn
                          </option>
                          <option value="scaffold_new">
                            Mode B: Auto-Scaffold bài mới
                          </option>
                          <option value="skip">Bỏ qua khối này</option>
                        </select>
                      </div>

                      <div className="md:col-span-4">
                        <select
                          disabled={action === 'skip'}
                          value={targetSecId ?? ''}
                          onChange={(e) => {
                            const nextSecId = e.target.value || null;
                            const firstAct = nextSecId
                              ? bookActivities.find((a) => a.section_id === nextSecId) ?? null
                              : null;
                            updateRowOverride(m.block.id, {
                              targetSectionId: nextSecId,
                              targetActivityId: firstAct?.id ?? null,
                            });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-white text-fc-text"
                        >
                          <option value="">
                            + Tạo chương mới: &ldquo;{m.block.sectionGroupTitle}&rdquo; (
                            {READING_CATEGORY_LABELS[m.block.sectionCategory]})
                          </option>
                          {bookSections.map((sec) => (
                            <option key={sec.id} value={sec.id}>
                              Chương: {sec.title}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-5">
                        {action === 'update_existing' ? (
                          <select
                            id={fieldPrefix + '-' + m.block.id + '-activity'} aria-label={'Bài đích cho ' + m.block.title}
                            value={targetActId ?? ''}
                            onChange={(e) =>
                              updateRowOverride(m.block.id, {
                                targetActivityId: e.target.value || null,
                              })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-white text-fc-text"
                          >
                            <option value="">— Chưa chọn activity (sẽ tạo mới) —</option>
                            {secActivities.map((act) => (
                              <option key={act.id} value={act.id}>
                                [{act.activity_type}] {act.title || act.instruction.slice(0, 48)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="px-2.5 py-1.5 rounded-lg bg-fc-selected border border-fc-selected-border text-fc-pressed font-medium flex items-center gap-1.5">
                            <Layers className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {action === 'skip'
                                ? 'Không thay đổi DB'
                                : `Sẽ tạo mới activity (${m.scaffoldActivityType})`}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            </fieldset>
            {applyJob ? <ImportJobProgress id={jobId} job={applyJob} /> : null}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--fc-ui-divider)]">
              <div className="text-xs text-fc-muted">
                Mode A giữ nguyên đề bài / đoạn văn gốc; chỉ cập nhật đáp án, giải thích &amp; chế độ chấm.
              </div>
              <div className="flex items-center gap-2">
                {onClose ? (
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={applying}
                    className="px-4 py-2 rounded-xl border border-[var(--fc-ui-divider)] text-xs font-semibold text-fc-muted hover:bg-[var(--fc-study-workspace)]"
                  >
                    Hủy
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={
                    applying || needsApplyCheck ||
                    (stats.updateCount === 0 && stats.scaffoldCount === 0)
                  }
                  onClick={() => void handleApply()}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-xs sm:text-sm font-bold shadow-xs disabled:opacity-50"
                >
                  {applying ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>
                    {applying
                      ? 'Đang áp dụng...'
                      : `Áp dụng bản xem trước (${stats.updateCount + stats.scaffoldCount} khối)`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
  );
};

export const ReadingBulkAnswerKeyModal: React.FC<ReadingBulkAnswerKeyModalProps> = ({
  open,
  onClose,
  book,
  sections,
  activities,
  onApplied,
  onNotify,
}) => (
  <Modal
    open={open}
    onClose={onClose}
    title={`Cài đáp án hàng loạt — ${book.title}`}
    maxWidthClass="max-w-5xl"
  >
    <ReadingBulkAnswerKeyPanel
      active={open}
      onClose={onClose}
      book={book}
      sections={sections}
      activities={activities}
      onApplied={onApplied}
      onNotify={onNotify}
    />
  </Modal>
);
