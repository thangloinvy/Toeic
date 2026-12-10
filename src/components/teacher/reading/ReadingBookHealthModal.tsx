import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  CheckCircle2,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Scissors,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import { Modal } from '../../ui/Modal';
import { dataService } from '../../../services/dataService';
import { aiCoachService } from '../../../services/modules/aiCoachService';
import type {
  ReadingActivityRecord,
  ReadingBookRecord,
  ReadingSectionRecord,
  ReadingSubmissionRecord,
} from '../../../types/reading';
import type { SectionPedagogicalIntent } from '../../../utils/readingBulkParser';
import { ReadingBookCover } from '../../reading/ReadingBookCover';
import { auditReadingBookHealth } from '../../../utils/readingBookHealthDoctor';

interface ReadingBookHealthModalProps {
  open: boolean;
  onClose: () => void;
  teacherId: string;
  book: ReadingBookRecord;
  sections: readonly ReadingSectionRecord[];
  activities: readonly ReadingActivityRecord[];
  submissions: readonly ReadingSubmissionRecord[];
  students: ReadonlyArray<{
    id: string;
    name: string;
    is_test_student?: boolean | null;
  }>;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
  onApplied: () => Promise<void>;
}

export const ReadingBookHealthModal: React.FC<ReadingBookHealthModalProps> = ({
  open,
  onClose,
  teacherId,
  book,
  sections,
  activities,
  submissions,
  students,
  onNotify,
  onApplied,
}) => {
  const [aiOverrides, setAiOverrides] = useState<
    Map<string, { intent: SectionPedagogicalIntent; reason?: string }>
  >(() => new Map());
  const [aiScanning, setAiScanning] = useState(false);
  const [aiScanMessage, setAiScanMessage] = useState<string | null>(null);

  const report = useMemo(
    () =>
      auditReadingBookHealth({
        book,
        sections,
        activities,
        submissions,
        students,
        aiOverrides,
      }),
    [book, sections, activities, submissions, students, aiOverrides]
  );

  // User selection state (auto-populated safely whenever report changes)
  const [selectedDeleteMetaIds, setSelectedDeleteMetaIds] = useState<Set<string>>(
    () => new Set()
  );
  const [selectedDeleteBogusActIds, setSelectedDeleteBogusActIds] = useState<
    Set<string>
  >(() => new Set());
  const [selectedMergeSecIds, setSelectedMergeSecIds] = useState<Set<string>>(
    () => new Set()
  );
  const [applyReorder, setApplyReorder] = useState(false);
  const [selectedTrimSecIds, setSelectedTrimSecIds] = useState<Set<string>>(
    () => new Set()
  );
  const [applyCoverUrl, setApplyCoverUrl] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyStepLabel, setApplyStepLabel] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setAiOverrides(new Map());
      setAiScanMessage(null);
      setApplyStepLabel(null);
      return;
    }
    setSelectedDeleteMetaIds(
      new Set(
        report.metadataToDelete
          .filter((m) => !m.safety.isRealStudentProtected)
          .map((m) => m.section.id)
      )
    );
    setSelectedDeleteBogusActIds(
      new Set(
        report.bogusActivitiesToDelete
          .filter((b) => !b.safety.isRealStudentProtected)
          .map((b) => b.activity.id)
      )
    );
    setSelectedMergeSecIds(
      new Set(
        report.chapterPairMerges
          .filter((p) => !p.safety.isRealStudentProtected)
          .map((p) => p.exerciseSection.id)
      )
    );
    setApplyReorder(report.reorderPlan.hasChanges);
    setSelectedTrimSecIds(new Set(report.storyTrims.map((t) => t.section.id)));
    setApplyCoverUrl(
      report.needsCover && report.suggestedCoverUrl ? report.suggestedCoverUrl : null
    );
  }, [open, book.id, report]);

  const handleRunAiReview = async () => {
    const bookSecs = [...sections]
      .filter((s) => s.book_id === book.id)
      .sort((a, b) => a.sort_order - b.sort_order);
    if (bookSecs.length === 0) return;

    setAiScanning(true);
    setAiScanMessage(null);
    try {
      const res = await aiCoachService.classifyReadingBookStructure({
        bookTitle: book.title,
        sections: bookSecs.map((s) => ({
          tempId: s.id,
          title: s.title,
          wordCount: s.word_count ?? 0,
          excerpt: (s.content_markdown ?? '').slice(0, 280),
        })),
      });
      const nextMap = new Map<
        string,
        { intent: SectionPedagogicalIntent; reason?: string }
      >();
      for (const item of res.data.items) {
        nextMap.set(item.tempId, { intent: item.intent, reason: item.reason });
      }
      setAiOverrides(nextMap);
      setAiScanMessage(
        `AI đã rà soát toàn bộ ${bookSecs.length} mục (${res.meta.provider}) và cập nhật bảng đề xuất bên dưới.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? `Không thể gọi AI rà soát sách: ${err.message}`
          : 'Không thể gọi AI rà soát sách.',
        'error'
      );
    } finally {
      setAiScanning(false);
    }
  };

  const totalSelectedActions =
    selectedDeleteMetaIds.size +
    selectedDeleteBogusActIds.size +
    selectedMergeSecIds.size +
    (applyReorder && report.reorderPlan.hasChanges ? 1 : 0) +
    selectedTrimSecIds.size +
    (applyCoverUrl ? 1 : 0);

  const handleApplySelectedFixes = async () => {
    if (totalSelectedActions === 0) {
      onClose();
      return;
    }

    setApplying(true);
    let completedOps = 0;
    const deletedSectionIds = new Set<string>();

    try {
      // 1. Cover update (100% safe)
      if (applyCoverUrl) {
        setApplyStepLabel('Đang gắn ảnh bìa cho sách...');
        await dataService.upsertReadingBook(teacherId, {
          ...book,
          cover_url: applyCoverUrl,
        });
        completedOps += 1;
      }

      // 2. Delete bogus activities on read-only sections (strictly non-protected)
      const bogusTargets = report.bogusActivitiesToDelete.filter(
        (b) =>
          selectedDeleteBogusActIds.has(b.activity.id) &&
          !b.safety.isRealStudentProtected
      );
      if (bogusTargets.length > 0) {
        setApplyStepLabel(
          `Đang xóa ${bogusTargets.length} bài tập giả ở mục Chỉ đọc...`
        );
        for (const item of bogusTargets) {
          await dataService.deleteReadingActivity(item.activity.id);
          completedOps += 1;
        }
      }

      // 3. Merge unpaired Chapter X Check sections (with 0 real student subs) into Chapter X Right column
      const mergeTargets = report.chapterPairMerges.filter(
        (p) =>
          selectedMergeSecIds.has(p.exerciseSection.id) &&
          !p.safety.isRealStudentProtected
      );
      if (mergeTargets.length > 0) {
        setApplyStepLabel(
          `Đang ghép ${mergeTargets.length} mục bài tập vào cột Phải chương truyện...`
        );
        for (const pair of mergeTargets) {
          const exActs = activities
            .filter((a) => a.section_id === pair.exerciseSection.id)
            .sort((a, b) => a.sort_order - b.sort_order);
          const existingTargetCount = activities.filter(
            (a) => a.section_id === pair.targetStorySection.id
          ).length;

          for (let idx = 0; idx < exActs.length; idx += 1) {
            const act = exActs[idx];
            await dataService.upsertReadingActivity({
              ...act,
              section_id: pair.targetStorySection.id,
              sort_order: existingTargetCount + idx + 1,
            });
          }

          await dataService.deleteReadingSection(pair.exerciseSection.id);
          deletedSectionIds.add(pair.exerciseSection.id);
          completedOps += 1;
        }
      }

      // 4. Delete author / publisher / copyright sections (strictly non-protected)
      const metaTargets = report.metadataToDelete.filter(
        (m) =>
          selectedDeleteMetaIds.has(m.section.id) &&
          !m.safety.isRealStudentProtected
      );
      if (metaTargets.length > 0) {
        setApplyStepLabel(
          `Đang dọn ${metaTargets.length} mục Tác giả / Nhà xuất bản / Bản quyền...`
        );
        for (const item of metaTargets) {
          await dataService.deleteReadingSection(item.section.id);
          deletedSectionIds.add(item.section.id);
          completedOps += 1;
        }
      }

      // 5. Trim inline exercises from story left column
      const trimTargets = report.storyTrims.filter(
        (t) =>
          selectedTrimSecIds.has(t.section.id) &&
          !deletedSectionIds.has(t.section.id)
      );
      if (trimTargets.length > 0) {
        setApplyStepLabel(
          `Đang làm gọn văn bản truyện cho ${trimTargets.length} chương...`
        );
        for (const trim of trimTargets) {
          await dataService.upsertReadingSection({
            ...trim.section,
            content_markdown: trim.cleanedMarkdown,
            word_count: trim.newWordCount,
          });
          completedOps += 1;
        }
      }

      // 6. Reorder surviving sections safely (sort_order only, zero ID mutations)
      if (applyReorder && report.reorderPlan.hasChanges) {
        setApplyStepLabel('Đang sắp xếp lại thứ tự mục lục chuẩn...');
        const survivingOrder = report.reorderPlan.recommendedOrderIds.filter(
          (id) => !deletedSectionIds.has(id)
        );
        if (survivingOrder.length > 0) {
          await dataService.reorderReadingSections(book.id, survivingOrder);
          completedOps += 1;
        }
      }

      await onApplied();
      onNotify(
        `Đã chuẩn hóa xong "${book.title}" (${completedOps} thao tác an toàn, giữ nguyên 100% bài làm học sinh thật)!`,
        'success'
      );
      onClose();
    } catch (err) {
      onNotify(
        err instanceof Error
          ? `Lỗi trong quá trình chuẩn hóa sách: ${err.message}`
          : 'Không thể áp dụng chuẩn hóa sách.',
        'error'
      );
    } finally {
      setApplying(false);
      setApplyStepLabel(null);
    }
  };

  const toggleSetItem = (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    id: string
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const hasAnyFindings =
    report.metadataToDelete.length > 0 ||
    report.bogusActivitiesToDelete.length > 0 ||
    report.chapterPairMerges.length > 0 ||
    report.reorderPlan.hasChanges ||
    report.storyTrims.length > 0 ||
    (report.needsCover && report.coverCandidates.length > 0);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="🩺 Quét & Chuẩn Hóa Sách Cũ"
      subtitle={`Sách: ${book.title} (${report.totalSections} mục)`}
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        {/* Safety Header & AI Re-Audit Button */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 font-bold text-emerald-800">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Chế độ bảo toàn bài làm học sinh thật</span>
              </span>
              {report.totalRealStudentSubmissions > 0 ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 font-bold text-indigo-800">
                  <Lock className="w-3 h-3" />
                  <span>
                    {report.totalRealStudentSubmissions} bài làm của{' '}
                    {report.realStudentNames.join(', ')}
                  </span>
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 font-semibold text-slate-600">
                  Chưa có học sinh thật làm bài (dọn sạch tự do)
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              Mọi mục đã có bài làm học sinh thật được khóa cứng 🔒 (không bao giờ xóa; chỉ cho phép sắp xếp thứ tự, gắn bìa hoặc làm gọn cột Truyện).
            </p>
          </div>

          <button
            type="button"
            disabled={aiScanning || applying}
            onClick={() => void handleRunAiReview()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 text-xs font-extrabold text-indigo-800 disabled:opacity-50 shrink-0"
            title="Dùng AI kiểm tra thêm các mục lạ (chỉ 1 lượt gọi)"
          >
            {aiScanning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>
              {aiScanning ? 'AI đang quét...' : 'AI rà soát lại toàn sách'}
            </span>
          </button>
        </div>

        {aiScanMessage ? (
          <div className="px-3.5 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-xs font-semibold text-indigo-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>{aiScanMessage}</span>
          </div>
        ) : null}

        {!hasAnyFindings ? (
          <div className="p-8 rounded-2xl border border-emerald-200 bg-emerald-50/50 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
            <div className="text-sm font-extrabold text-emerald-950">
              Cuốn sách này đã đạt chuẩn — không phát hiện lỗi cũ!
            </div>
            <p className="text-xs text-emerald-800">
              Không có mục Tác giả/NXB rác, không có bài tập giả, thứ tự mục lục và bìa sách đều hợp lệ.
            </p>
          </div>
        ) : (
          <div className="space-y-3 max-h-[54vh] overflow-y-auto pr-1 clean-scroll">
            {/* 1. Author / Publisher / Copyright sections */}
            {report.metadataToDelete.length > 0 ? (
              <div className="rounded-xl border border-rose-200 bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-rose-50/70 border-b border-rose-200 flex items-center justify-between text-xs font-extrabold text-rose-950">
                  <span className="inline-flex items-center gap-1.5">
                    <Trash2 className="w-4 h-4 text-rose-600" />
                    <span>
                      1. Xóa mục Tác giả / Nhà xuất bản / Bản quyền (
                      {report.metadataToDelete.length})
                    </span>
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {report.metadataToDelete.map((item) => {
                    const locked = item.safety.isRealStudentProtected;
                    const checked =
                      !locked && selectedDeleteMetaIds.has(item.section.id);
                    return (
                      <label
                        key={item.section.id}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                          locked
                            ? 'bg-slate-50 opacity-75 cursor-not-allowed'
                            : 'hover:bg-slate-50 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            disabled={locked}
                            checked={checked}
                            onChange={() =>
                              toggleSetItem(setSelectedDeleteMetaIds, item.section.id)
                            }
                            className="mt-0.5 rounded border-slate-300 text-rose-600"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900">
                              #{item.section.sort_order} • {item.section.title}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {item.intentReason}
                            </div>
                          </div>
                        </div>
                        {locked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-[10px] font-bold text-amber-900 shrink-0">
                            <Lock className="w-3 h-3" />
                            <span>
                              Bảo toàn bài của {item.safety.realStudentNames.join(', ')}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-rose-700 shrink-0">
                            An toàn để xóa
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* 2. Bogus activities on read-only sections */}
            {report.bogusActivitiesToDelete.length > 0 ? (
              <div className="rounded-xl border border-amber-200 bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-amber-50/70 border-b border-amber-200 flex items-center justify-between text-xs font-extrabold text-amber-950">
                  <span className="inline-flex items-center gap-1.5">
                    <Stethoscope className="w-4 h-4 text-amber-600" />
                    <span>
                      2. Xóa bài tập giả trên mục Chỉ đọc (
                      {report.bogusActivitiesToDelete.length})
                    </span>
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {report.bogusActivitiesToDelete.map((item) => {
                    const locked = item.safety.isRealStudentProtected;
                    const checked =
                      !locked && selectedDeleteBogusActIds.has(item.activity.id);
                    return (
                      <label
                        key={item.activity.id}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                          locked
                            ? 'bg-slate-50 opacity-75 cursor-not-allowed'
                            : 'hover:bg-slate-50 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            disabled={locked}
                            checked={checked}
                            onChange={() =>
                              toggleSetItem(
                                setSelectedDeleteBogusActIds,
                                item.activity.id
                              )
                            }
                            className="mt-0.5 rounded border-slate-300 text-amber-600"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900">
                              [{item.section.title}] → {item.activity.title || item.activity.instruction}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {item.reason}
                            </div>
                          </div>
                        </div>
                        {locked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-[10px] font-bold text-amber-900 shrink-0">
                            <Lock className="w-3 h-3" />
                            <span>
                              Bảo toàn bài của {item.safety.realStudentNames.join(', ')}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-amber-700 shrink-0">
                            Xóa bài tập giả
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* 3. Chapter X Check pair merges */}
            {report.chapterPairMerges.length > 0 ? (
              <div className="rounded-xl border border-indigo-200 bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-indigo-50/70 border-b border-indigo-200 flex items-center justify-between text-xs font-extrabold text-indigo-950">
                  <span className="inline-flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-indigo-600" />
                    <span>
                      3. Ghép bài tập Chapter Check tách rời vào đúng chương (
                      {report.chapterPairMerges.length})
                    </span>
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {report.chapterPairMerges.map((pair) => {
                    const locked = pair.safety.isRealStudentProtected;
                    const checked =
                      !locked && selectedMergeSecIds.has(pair.exerciseSection.id);
                    return (
                      <label
                        key={pair.exerciseSection.id}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                          locked
                            ? 'bg-slate-50 opacity-85 cursor-not-allowed'
                            : 'hover:bg-slate-50 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            disabled={locked}
                            checked={checked}
                            onChange={() =>
                              toggleSetItem(
                                setSelectedMergeSecIds,
                                pair.exerciseSection.id
                              )
                            }
                            className="mt-0.5 rounded border-slate-300 text-indigo-600"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900">
                              &ldquo;{pair.exerciseSection.title}&rdquo; ({pair.activitiesCount} bài tập) → &ldquo;{pair.targetStorySection.title}&rdquo;
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {locked
                                ? `Đã có bài làm của ${pair.safety.realStudentNames.join(', ')} → giữ nguyên ID và chỉ dời lên sát sau "${pair.targetStorySection.title}" ở bước Sắp xếp thứ tự.`
                                : `Chuyển toàn bộ bài tập vào cột Phải của "${pair.targetStorySection.title}" và xóa mục vỏ thừa.`}
                            </div>
                          </div>
                        </div>
                        {locked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 border border-indigo-300 text-[10px] font-bold text-indigo-900 shrink-0">
                            <Lock className="w-3 h-3" />
                            <span>Chỉ dời vị trí</span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-indigo-700 shrink-0">
                            Gộp vào cột Phải
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* 4. Reorder sections */}
            {report.reorderPlan.hasChanges ? (
              <div className="rounded-xl border border-violet-200 bg-white overflow-hidden">
                <label className="px-3.5 py-3 flex items-start gap-2.5 text-xs cursor-pointer hover:bg-violet-50/40">
                  <input
                    type="checkbox"
                    checked={applyReorder}
                    onChange={(e) => setApplyReorder(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-violet-600"
                  />
                  <div className="space-y-1 flex-1">
                    <div className="font-extrabold text-violet-950 flex items-center gap-1.5">
                      <ArrowDownUp className="w-4 h-4 text-violet-600" />
                      <span>
                        4. Sắp xếp lại thứ tự mục lục chuẩn (100% an toàn, giữ nguyên ID &amp; bài làm)
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Đưa <i>Before Reading / Think Ahead</i> lên trước Chapter 1, ghép/dời bài tập liên chương sát sau chương tương ứng, đưa <i>After Reading / Project / Glossary</i> về cuối. ({report.reorderPlan.movedTitles.length} mục đổi vị trí).
                    </div>
                  </div>
                </label>
              </div>
            ) : null}

            {/* 5. Trim inline exercises from story text */}
            {report.storyTrims.length > 0 ? (
              <div className="rounded-xl border border-teal-200 bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-teal-50/70 border-b border-teal-200 text-xs font-extrabold text-teal-950 flex items-center gap-1.5">
                  <Scissors className="w-4 h-4 text-teal-600" />
                  <span>
                    5. Cắt phần bài tập dính cuối cột Truyện ({report.storyTrims.length} chương, an toàn 100%)
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {report.storyTrims.map((trim) => (
                    <label
                      key={trim.section.id}
                      className="px-3.5 py-2.5 flex items-start gap-2.5 text-xs cursor-pointer hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={selectedTrimSecIds.has(trim.section.id)}
                        onChange={() =>
                          toggleSetItem(setSelectedTrimSecIds, trim.section.id)
                        }
                        className="mt-0.5 rounded border-slate-300 text-teal-600"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-bold text-slate-900">
                          {trim.section.title} (gỡ {trim.removedWordCount} từ phần câu hỏi → còn {trim.newWordCount} từ truyện thuần)
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 truncate">
                          Đoạn cắt: {trim.strippedPreview}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            ) : null}

            {/* 6. Auto cover picker if book has no cover_url */}
            {report.needsCover && report.coverCandidates.length > 0 ? (
              <div className="rounded-xl border border-sky-200 bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-sky-50/70 border-b border-sky-200 text-xs font-extrabold text-sky-950 flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-sky-600" />
                  <span>6. Tự động gắn ảnh bìa (Sách đang trống ảnh bìa)</span>
                </div>
                <div className="p-3.5 flex flex-wrap items-start gap-4">
                  <ReadingBookCover
                    title={book.title}
                    coverUrl={applyCoverUrl}
                    level={book.level}
                    size="preview"
                  />
                  <div className="flex-1 min-w-0 space-y-2">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(applyCoverUrl)}
                        onChange={(e) =>
                          setApplyCoverUrl(
                            e.target.checked
                              ? report.suggestedCoverUrl ??
                                  report.coverCandidates[0]?.url ??
                                  null
                              : null
                          )
                        }
                        className="rounded border-slate-300 text-sky-600"
                      />
                      <span>Gắn ảnh bìa này cho sách (hiện trên mục Cần làm của học sinh)</span>
                    </label>
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {report.coverCandidates.map((cand) => {
                        const selected = applyCoverUrl === cand.url;
                        return (
                          <button
                            key={cand.url}
                            type="button"
                            onClick={() => setApplyCoverUrl(cand.url)}
                            title={`Chọn ảnh từ "${cand.sectionTitle}"`}
                            className={`w-10 aspect-[2/3] rounded-md overflow-hidden border-2 shrink-0 transition-all ${
                              selected
                                ? 'border-sky-600 ring-2 ring-sky-300 scale-105'
                                : 'border-slate-200 hover:border-sky-400'
                            }`}
                          >
                            <img
                              src={cand.url}
                              alt={cand.sectionTitle}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
          <span className="text-xs text-slate-600 font-semibold">
            {applyStepLabel
              ? applyStepLabel
              : totalSelectedActions > 0
                ? `Đã chọn ${totalSelectedActions} hạng mục chuẩn hóa an toàn.`
                : 'Không có hạng mục nào được chọn.'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={applying}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Đóng
            </button>
            {hasAnyFindings ? (
              <button
                type="button"
                disabled={applying || totalSelectedActions === 0}
                onClick={() => void handleApplySelectedFixes()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white disabled:opacity-50"
              >
                {applying ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>
                  {applying
                    ? 'Đang chuẩn hóa...'
                    : `Áp dụng ${totalSelectedActions} mục đã chọn`}
                </span>
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </Modal>
  );
};
