import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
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
import { Modal } from '../../ui/Modal';
import { dataService } from '../../../services/dataService';
import type {
  BulkApplyReadingAnswerKeyItemInput,
  BulkApplyReadingAnswerKeyResult,
} from '../../../services/domains/readingDomain';
import {
  READING_CATEGORY_LABELS,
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

function summarizeAnswerKeyPreview(match: ReadingAnswerKeyPreviewMatch, effectiveMode: 'auto' | 'manual', act: ReadingActivityRecord | null): string {
  const { mappedAnswerKey } = remapParsedAnswerKeyForActivity(match.block, act, effectiveMode);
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
    if (!active) {
      setStep('input');
      setApplying(false);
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

  const stats = useMemo(() => {
    let updateCount = 0;
    let scaffoldCount = 0;
    let skipCount = 0;
    let manualCount = 0;
    let autoCount = 0;
    for (const m of previewMatches) {
      const ov = overrides[m.block.id];
      const action = ov?.action ?? m.action;
      const gMode = ov?.gradingMode ?? m.effectiveGradingMode;
      if (action === 'skip') {
        skipCount += 1;
        continue;
      }
      if (action === 'update_existing') updateCount += 1;
      else scaffoldCount += 1;
      if (gMode === 'manual') manualCount += 1;
      else autoCount += 1;
    }
    return { updateCount, scaffoldCount, skipCount, manualCount, autoCount };
  }, [previewMatches, overrides]);

  const handleApply = async () => {
    if (previewMatches.length === 0) return;
    setApplying(true);
    try {
      const items: BulkApplyReadingAnswerKeyItemInput[] = previewMatches.map((m) => {
        const ov = overrides[m.block.id];
        const action = ov?.action ?? m.action;
        const effectiveMode = ov?.gradingMode ?? m.effectiveGradingMode;
        const targetSecId = ov?.targetSectionId ?? m.matchedSection?.id ?? null;
        const targetActId =
          action === 'update_existing'
            ? ov?.targetActivityId ?? m.matchedActivity?.id ?? null
            : null;
        const targetAct = targetActId
          ? bookActivities.find((a) => a.id === targetActId) ?? null
          : null;

        const effectiveAction =
          action === 'update_existing' && !targetAct ? 'scaffold_new' : action;

        const { mappedAnswerKey } = remapParsedAnswerKeyForActivity(
          m.block,
          effectiveAction === 'update_existing' ? targetAct : null,
          effectiveMode
        );
        const scaffold = buildScaffoldForAnswerKeyBlock(m.block, effectiveMode);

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
          grading_mode: effectiveMode,
          payload:
            effectiveAction === 'scaffold_new' ? scaffold.payload : undefined,
          answer_key:
            effectiveMode === 'manual'
              ? null
              : effectiveAction === 'scaffold_new'
                ? scaffold.answerKey
                : mappedAnswerKey,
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

      await onApplied(result);
      onNotify(
        `Đã áp dụng thành công: cập nhật ${result.updated_count} bài, tạo mới ${result.created_sections_count} mục / ${result.created_activities_count} bài, chấm lại ${result.regraded_submissions_count} bài nộp!`,
        'success'
      );
      onClose?.();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể áp dụng bộ Answer Key.',
        'error'
      );
    } finally {
      setApplying(false);
    }
  };

  return (
      <div className="space-y-4">
        {/* Step Indicator */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
          <div className="flex items-center gap-2 text-xs font-bold">
            <span
              className={`px-2.5 py-1 rounded-full ${
                step === 'input'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              1. Dán Answer Key (Markdown / Word)
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
            <span
              className={`px-2.5 py-1 rounded-full ${
                step === 'preview'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              2. Xem trước ánh xạ &amp; Auto-Scaffold
            </span>
          </div>

          {step === 'preview' ? (
            <button
              type="button"
              onClick={() => setStep('input')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Quay lại sửa văn bản</span>
            </button>
          ) : null}
        </div>

        {step === 'input' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs sm:text-sm text-slate-600">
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-xs font-bold text-amber-950"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Chèn mẫu thử</span>
                </button>
                {rawText.trim() ? (
                  <button
                    type="button"
                    onClick={() => setRawText('')}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Xóa
                  </button>
                ) : null}
              </div>
            </div>

            <textarea
              rows={15}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`# BEYOND THE STORY\n\n**READ & RESEARCH** ...\nStudents’ own answers\n\n## Chapter Check\n**CHAPTER 1 Are the sentences true or false?**\n1 true\n2 false (She could not see ...) ...`}
              className="w-full px-3.5 py-3 text-xs sm:text-sm font-mono bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs text-slate-600 flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-600" />
                {parsed.blocks.length > 0 ? (
                  <span>
                    Nhận diện sẵn{' '}
                    <b className="text-indigo-700">{parsed.blocks.length}</b> khối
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
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Đóng
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={parsed.blocks.length === 0}
                  onClick={() => setStep('preview')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Phân tích &amp; Xem trước ({parsed.blocks.length})</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Global stats + checkboxes */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-900 font-bold">
                  Cập nhật bài có sẵn: {stats.updateCount}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-sky-100 text-sky-900 font-bold">
                  Auto-Scaffold bài mới: {stats.scaffoldCount}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 font-bold">
                  Tự động chấm (Auto): {stats.autoCount}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-950 font-bold">
                  GV tự chấm (Manual): {stats.manualCount}
                </span>
                {stats.skipCount > 0 ? (
                  <span className="px-2.5 py-1 rounded-full bg-slate-200 text-slate-700 font-semibold">
                    Bỏ qua: {stats.skipCount}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-3 text-xs text-slate-700 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={regradeAuto}
                    onChange={(e) => setRegradeAuto(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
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
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Cho HS xem gợi ý Possible answers ngay sau khi nộp</span>
                </label>
              </div>
            </div>

            {parsed.globalWarnings.length > 0 ? (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                {parsed.globalWarnings.map((w, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            ) : null}

            {/* Preview Mapping Rows */}
            <div className="max-h-[52vh] overflow-y-auto space-y-2.5 pr-1">
              {previewMatches.map((m) => {
                const ov = overrides[m.block.id];
                const action = ov?.action ?? m.action;
                const gMode = ov?.gradingMode ?? m.effectiveGradingMode;
                const targetSecId = ov?.targetSectionId ?? m.matchedSection?.id ?? '';
                const secActivities = targetSecId
                  ? bookActivities.filter((a) => a.section_id === targetSecId)
                  : bookActivities;
                const targetActId = ov?.targetActivityId ?? m.matchedActivity?.id ?? '';
                const targetAct = targetActId
                  ? bookActivities.find((a) => a.id === targetActId) ?? null
                  : null;
                const hasCandidateAuto = Boolean(m.block.candidateAutoAnswerKey);
                const answerSummary = summarizeAnswerKeyPreview(m, gMode, action === 'update_existing' ? targetAct : null);
                const expCount = Object.keys(m.block.itemExplanations ?? {}).length;

                return (
                  <div
                    key={m.block.id}
                    className={`rounded-xl border p-3.5 space-y-2.5 transition-all ${
                      action === 'skip'
                        ? 'bg-slate-50 border-slate-200 opacity-60'
                        : action === 'update_existing'
                          ? 'bg-white border-emerald-200'
                          : 'bg-sky-50/40 border-sky-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            {m.block.sectionGroupTitle}
                          </span>
                          <span className="text-xs font-extrabold text-slate-900">
                            {m.block.title}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {m.block.detectedPattern} →{' '}
                            {action === 'update_existing' && targetAct
                              ? targetAct.activity_type
                              : m.scaffoldActivityType}
                          </span>
                          {expCount > 0 ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                              +{expCount} giải thích ngoặc đơn
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-slate-600 line-clamp-2">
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
                              ? 'bg-amber-50 border-amber-300 text-amber-950'
                              : 'bg-emerald-50 border-emerald-300 text-emerald-900'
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
                    <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <span className="truncate font-medium">
                        <Key className="w-3.5 h-3.5 inline mr-1 text-indigo-600" />
                        {answerSummary}
                      </span>
                      <span className="text-[11px] text-slate-500">{m.matchReason}</span>
                    </div>

                    {/* Target Mapping Controls */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center text-xs">
                      <div className="md:col-span-3">
                        <select
                          value={action}
                          onChange={(e) => {
                            const nextAction = e.target.value as PreviewRowOverride['action'];
                            updateRowOverride(m.block.id, { action: nextAction });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold text-slate-800"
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
                          value={targetSecId}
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
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700"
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
                            value={targetActId}
                            onChange={(e) =>
                              updateRowOverride(m.block.id, {
                                targetActivityId: e.target.value || null,
                              })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700"
                          >
                            <option value="">— Chưa chọn activity (sẽ tạo mới) —</option>
                            {secActivities.map((act) => (
                              <option key={act.id} value={act.id}>
                                [{act.activity_type}] {act.title || act.instruction.slice(0, 48)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="px-2.5 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 font-medium flex items-center gap-1.5">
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

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
              <div className="text-xs text-slate-500">
                Mode A giữ nguyên đề bài / đoạn văn gốc; chỉ cập nhật đáp án, giải thích &amp; chế độ chấm.
              </div>
              <div className="flex items-center gap-2">
                {onClose ? (
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={
                    applying ||
                    (stats.updateCount === 0 && stats.scaffoldCount === 0)
                  }
                  onClick={() => void handleApply()}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-xs disabled:opacity-50"
                >
                  {applying ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>
                    {applying
                      ? 'Đang áp dụng...'
                      : `Áp dụng (${stats.updateCount + stats.scaffoldCount} khối)`}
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
