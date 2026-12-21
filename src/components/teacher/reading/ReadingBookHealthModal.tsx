import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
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
    Map<
      string,
      { intent: SectionPedagogicalIntent; reason?: string; source?: 'ai' | 'manual' }
    >
  >(() => new Map());
  const [aiScanning, setAiScanning] = useState(false);
  const [aiLastScanMeta, setAiLastScanMeta] = useState<{
    provider: string;
    model: string;
    totalCount: number;
    matchedCount: number;
  } | null>(null);
  const [showAllSectionsTable, setShowAllSectionsTable] = useState(false);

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
  const [selectedMatchingUpgradeIds, setSelectedMatchingUpgradeIds] = useState<
    Set<string>
  >(() => new Set());
  const [selectedMcqUpgradeIds, setSelectedMcqUpgradeIds] = useState<
    Set<string>
  >(() => new Set());
  const [selectedWordSearchUpgradeIds, setSelectedWordSearchUpgradeIds] = useState<
    Set<string>
  >(() => new Set());
  const [selectedVocabExtractSecIds, setSelectedVocabExtractSecIds] = useState<
    Set<string>
  >(() => new Set());
  const [selectedExerciseExtractSecIds, setSelectedExerciseExtractSecIds] = useState<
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
  const [reorderingRowId, setReorderingRowId] = useState<string | null>(null);
  const [clearingSectionActsId, setClearingSectionActsId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setAiOverrides(new Map());
      setAiLastScanMeta(null);
      setShowAllSectionsTable(false);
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
    setSelectedMatchingUpgradeIds(
      new Set(
        report.matchingUpgrades
          .filter((m) => !m.safety.isRealStudentProtected)
          .map((m) => m.activity.id)
      )
    );
    setSelectedMcqUpgradeIds(
      new Set(
        report.multipleChoiceUpgrades
          .filter((m) => !m.safety.isRealStudentProtected)
          .map((m) => m.activity.id)
      )
    );
    setSelectedWordSearchUpgradeIds(
      new Set(
        report.wordSearchUpgrades
          .filter((w) => !w.safety.isRealStudentProtected)
          .map((w) => w.activity.id)
      )
    );
    setSelectedVocabExtractSecIds(
      new Set(
        report.sectionVocabExtractions
          .filter((v) => !v.safety.isRealStudentProtected)
          .map((v) => v.section.id)
      )
    );
    setSelectedExerciseExtractSecIds(
      new Set(
        report.sectionExerciseExtractions
          .filter((v) => !v.safety.isRealStudentProtected)
          .map((v) => v.section.id)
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
    setAiLastScanMeta(null);
    try {
      const res = await aiCoachService.classifyReadingBookStructure({
        bookTitle: book.title,
        sections: bookSecs.map((s) => ({
          tempId: s.id,
          title: s.title,
          wordCount: s.word_count ?? 0,
          excerpt: (s.content_markdown ?? '').slice(0, 400),
        })),
      });
      const nextMap = new Map<
        string,
        { intent: SectionPedagogicalIntent; reason?: string; source?: 'ai' | 'manual' }
      >();
      for (const item of res.data.items) {
        nextMap.set(item.tempId, {
          intent: item.intent,
          reason: item.reason,
          source: 'ai',
        });
      }
      setAiOverrides(nextMap);
      setAiLastScanMeta({
        provider: res.meta.provider,
        model: res.meta.model,
        totalCount: bookSecs.length,
        matchedCount: nextMap.size,
      });
      setShowAllSectionsTable(true);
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
    selectedMcqUpgradeIds.size +
    selectedMatchingUpgradeIds.size +
    selectedWordSearchUpgradeIds.size +
    selectedVocabExtractSecIds.size +
    selectedExerciseExtractSecIds.size +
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

      // 2a. Upgrade legacy misclassified MCQ activities into interactive multiple_choice
      const mcqTargets = report.multipleChoiceUpgrades.filter(
        (m) =>
          selectedMcqUpgradeIds.has(m.activity.id) &&
          !m.safety.isRealStudentProtected &&
          !deletedSectionIds.has(m.section.id)
      );
      if (mcqTargets.length > 0) {
        setApplyStepLabel(
          `Đang nâng cấp ${mcqTargets.length} bài tập sang Trắc nghiệm A/B/C/D (multiple_choice)...`
        );
        for (const item of mcqTargets) {
          await dataService.upsertReadingActivity({
            ...item.activity,
            activity_type: 'multiple_choice',
            grading_mode: 'auto',
            payload: item.payload,
            ...(item.answerKey ? { answer_key: item.answerKey } : {}),
          });
          completedOps += 1;
        }
      }

      // 2b. Upgrade legacy misclassified Matching activities into interactive Matching card boards
      const matchingTargets = report.matchingUpgrades.filter(
        (m) =>
          selectedMatchingUpgradeIds.has(m.activity.id) &&
          !m.safety.isRealStudentProtected &&
          !deletedSectionIds.has(m.section.id)
      );
      if (matchingTargets.length > 0) {
        setApplyStepLabel(
          `Đang nâng cấp ${matchingTargets.length} bài tập sang thẻ Nối cặp (Matching)...`
        );
        for (const item of matchingTargets) {
          await dataService.upsertReadingActivity({
            ...item.activity,
            activity_type: 'matching',
            grading_mode: 'auto',
            payload: item.payload,
          });
          completedOps += 1;
        }
      }

      // 2c. Upgrade legacy misclassified Word Square activities into interactive Word Search grids
      const wsTargets = report.wordSearchUpgrades.filter(
        (w) =>
          selectedWordSearchUpgradeIds.has(w.activity.id) &&
          !w.safety.isRealStudentProtected &&
          !deletedSectionIds.has(w.section.id)
      );
      if (wsTargets.length > 0) {
        setApplyStepLabel(
          `Đang nâng cấp ${wsTargets.length} bài tập sang Ô chữ Word Search...`
        );
        for (const item of wsTargets) {
          await dataService.upsertReadingActivity({
            ...item.activity,
            activity_type: 'text_highlight',
            grading_mode: 'auto',
            payload: item.payload,
            answer_key: item.answerKey,
          });
          completedOps += 1;
        }
      }

      // 2d. Extract Matching & Word Search hidden inside Vocabulary / Before Reading markdown
      const vocabExtractTargets = report.sectionVocabExtractions.filter(
        (v) =>
          selectedVocabExtractSecIds.has(v.section.id) &&
          !v.safety.isRealStudentProtected &&
          !deletedSectionIds.has(v.section.id)
      );
      if (vocabExtractTargets.length > 0) {
        setApplyStepLabel(
          `Đang trích xuất bài tập Matching / Word Search cho ${vocabExtractTargets.length} mục...`
        );
        for (const item of vocabExtractTargets) {
          const existingCount = activities.filter(
            (a) => a.section_id === item.section.id
          ).length;
          for (let idx = 0; idx < item.activitiesToCreate.length; idx++) {
            const draft = item.activitiesToCreate[idx];
            await dataService.upsertReadingActivity({
              section_id: item.section.id,
              sort_order: existingCount + idx + 1,
              title: draft.title,
              instruction: draft.instruction,
              activity_type: draft.activity_type,
              grading_mode: draft.grading_mode,
              payload: draft.payload,
              answer_key: draft.answer_key,
            });
            completedOps += 1;
          }
        }
      }

      // 2e. Extract missing exercises (e.g. Comprehension check) on 0-activity exercise blocks
      const extractedCreatedBySec = new Map<string, number>();
      const exerciseExtractTargets = report.sectionExerciseExtractions.filter(
        (v) =>
          selectedExerciseExtractSecIds.has(v.section.id) &&
          !v.safety.isRealStudentProtected &&
          !deletedSectionIds.has(v.section.id)
      );
      if (exerciseExtractTargets.length > 0) {
        setApplyStepLabel(
          `Đang tạo bài tập tương tác cho ${exerciseExtractTargets.length} mục Comprehension / Exercise...`
        );
        const mergeExerciseSecIds = new Set(
          report.chapterPairMerges
            .filter(
              (p) =>
                selectedMergeSecIds.has(p.exerciseSection.id) &&
                !p.safety.isRealStudentProtected
            )
            .map((p) => p.exerciseSection.id)
        );
        for (const item of exerciseExtractTargets) {
          // Nếu mục này sẽ được gộp ngay bên dưới, tạo thẳng vào chương đích luôn!
          const mergePair = mergeExerciseSecIds.has(item.section.id)
            ? report.chapterPairMerges.find(
                (p) => p.exerciseSection.id === item.section.id
              )
            : undefined;
          const destSecId = mergePair
            ? mergePair.targetStorySection.id
            : item.section.id;
          const existingCount =
            activities.filter((a) => a.section_id === destSecId).length +
            (extractedCreatedBySec.get(destSecId) ?? 0);
          for (let idx = 0; idx < item.activitiesToCreate.length; idx += 1) {
            const draft = item.activitiesToCreate[idx];
            await dataService.upsertReadingActivity({
              section_id: destSecId,
              sort_order: existingCount + idx + 1,
              title: draft.title,
              instruction: draft.instruction,
              activity_type: draft.activity_type,
              grading_mode: draft.grading_mode,
              payload: draft.payload,
              answer_key: draft.answer_key,
            });
            extractedCreatedBySec.set(
              destSecId,
              (extractedCreatedBySec.get(destSecId) ?? 0) + 1
            );
            completedOps += 1;
          }
          if (mergePair) {
            extractedCreatedBySec.set(item.section.id, -1); // mark already created in target
          }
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
          if (trim.extractedActivities && trim.extractedActivities.length > 0) {
            const existingTargetCount = activities.filter(
              (a) => a.section_id === trim.section.id
            ).length;
            for (let aIdx = 0; aIdx < trim.extractedActivities.length; aIdx += 1) {
              const draft = trim.extractedActivities[aIdx];
              await dataService.upsertReadingActivity({
                section_id: trim.section.id,
                sort_order: existingTargetCount + aIdx + 1,
                title: draft.title,
                instruction: draft.instruction,
                activity_type: draft.activity_type,
                grading_mode: draft.grading_mode,
                payload: draft.payload,
                answer_key: draft.answer_key,
              });
            }
          }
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

  const handleOverrideSectionIntent = (
    sectionId: string,
    nextIntent: SectionPedagogicalIntent
  ) => {
    setAiOverrides((prev) => {
      const next = new Map(prev);
      next.set(sectionId, {
        intent: nextIntent,
        reason: 'Giáo viên tự chọn vai trò trong bảng rà soát',
        source: 'manual',
      });
      return next;
    });
  };

  const handleMoveAuditSection = async (idx: number, delta: -1 | 1) => {
    const targetIdx = idx + delta;
    if (
      targetIdx < 0 ||
      targetIdx >= report.sectionAudits.length ||
      reorderingRowId ||
      applying
    ) {
      return;
    }
    const orderedIds = report.sectionAudits.map((r) => r.section.id);
    const movingId = orderedIds[idx];
    const [moved] = orderedIds.splice(idx, 1);
    orderedIds.splice(targetIdx, 0, moved);
    setReorderingRowId(movingId);
    try {
      await dataService.reorderReadingSections(book.id, orderedIds);
      await onApplied();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể đổi thứ tự mục.',
        'error'
      );
    } finally {
      setReorderingRowId(null);
    }
  };

  const handleClearSectionActivities = async (
    row: (typeof report.sectionAudits)[number]
  ) => {
    if (
      row.safety.isRealStudentProtected ||
      row.activitiesCount === 0 ||
      clearingSectionActsId ||
      applying
    ) {
      return;
    }
    const targetActs = activities.filter((a) => a.section_id === row.section.id);
    if (targetActs.length === 0) return;

    setClearingSectionActsId(row.section.id);
    try {
      for (const act of targetActs) {
        await dataService.deleteReadingActivity(act.id);
      }
      await onApplied();
      onNotify(
        `Đã xóa ${targetActs.length} bài tập ở mục "${row.section.title}". Học sinh sẽ chỉ đọc nội dung thuần của mục này.`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể xóa bài tập của mục.',
        'error'
      );
    } finally {
      setClearingSectionActsId(null);
    }
  };

  const intentCounts = useMemo(() => {
    const counts: Record<SectionPedagogicalIntent, number> = {
      story_chapter: 0,
      exercise_block: 0,
      read_only_reference: 0,
      metadata_skip: 0,
    };
    for (const row of report.sectionAudits) {
      counts[row.resolvedIntent] += 1;
    }
    return counts;
  }, [report.sectionAudits]);

  const hasAnyFindings =
    report.metadataToDelete.length > 0 ||
    report.bogusActivitiesToDelete.length > 0 ||
    report.multipleChoiceUpgrades.length > 0 ||
    report.matchingUpgrades.length > 0 ||
    report.wordSearchUpgrades.length > 0 ||
    report.sectionVocabExtractions.length > 0 ||
    report.sectionExerciseExtractions.length > 0 ||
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
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-4">
        {/* Safety Header & AI Re-Audit Button */}
        <div className="p-3.5 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 font-bold text-[var(--fc-study-success-ink)]">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Chế độ bảo toàn bài làm học sinh thật</span>
              </span>
              {report.totalRealStudentSubmissions > 0 ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] font-bold text-[var(--fc-study-primary)]">
                  <Lock className="w-3 h-3" />
                  <span>
                    {report.totalRealStudentSubmissions} bài làm của{' '}
                    {report.realStudentNames.join(', ')}
                  </span>
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-full bg-fc-workspace border border-[var(--fc-ui-divider)] font-semibold text-fc-muted">
                  Chưa có học sinh thật làm bài (dọn sạch tự do)
                </span>
              )}
              {report.isBackLoadedBook ? (
                <span className="px-2.5 py-1 rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 font-semibold text-[var(--fc-study-pending)]">
                  📚 Sách dồn bài tập cuối sách — bật gợi ý ghép/sắp xếp
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-full bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 font-semibold text-[var(--fc-study-success-ink)]">
                  ✓ Sách xếp xen kẽ — giữ nguyên trật tự gốc
                </span>
              )}
            </div>
            <p className="text-[11px] text-fc-muted">
              Mọi mục đã có bài làm học sinh thật được khóa cứng 🔒 (không bao giờ xóa; chỉ cho phép sắp xếp thứ tự, gắn bìa hoặc làm gọn cột Truyện).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowAllSectionsTable((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-fc-workspace border border-fc-control text-xs font-bold text-fc-text"
            >
              {showAllSectionsTable ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              <span>
                {showAllSectionsTable
                  ? 'Ẩn bảng chi tiết'
                  : `Xem ${report.totalSections} mục`}
              </span>
            </button>
            <button
              type="button"
              disabled={aiScanning || applying}
              onClick={() => void handleRunAiReview()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-primary)]/45 text-xs font-extrabold text-[var(--fc-study-primary)] disabled:opacity-50"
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
        </div>

        {aiLastScanMeta ? (
          <div className="px-3.5 py-2.5 rounded-xl bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-xs text-[var(--fc-ui-text)] space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold">
                <Sparkles className="w-4 h-4 text-[var(--fc-study-primary)] shrink-0" />
                <span>
                  AI đã rà soát {aiLastScanMeta.matchedCount}/{aiLastScanMeta.totalCount} mục (
                  {aiLastScanMeta.provider})
                </span>
              </span>
              <span className="text-[11px] font-semibold text-[var(--fc-study-primary)]">
                {intentCounts.story_chapter} Truyện • {intentCounts.exercise_block} Bài tập •{' '}
                {intentCounts.read_only_reference} Chỉ đọc • {intentCounts.metadata_skip} Mục rác
              </span>
            </div>
            {aiLastScanMeta.matchedCount < aiLastScanMeta.totalCount ? (
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--fc-study-pending)] bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 rounded-lg px-2.5 py-1">
                <AlertTriangle className="w-3.5 h-3.5 text-[var(--fc-study-pending)] shrink-0" />
                <span>
                  AI chỉ trả kết quả cho {aiLastScanMeta.matchedCount}/{aiLastScanMeta.totalCount}{' '}
                  mục; các mục còn lại đang dùng phân loại quy tắc tự động bên dưới.
                </span>
              </div>
            ) : null}
            <p className="text-[11px] text-[var(--fc-study-primary)]">
              {hasAnyFindings
                ? 'Đã cập nhật danh sách đề xuất xử lý và mở bảng chi tiết từng mục ở bên dưới.'
                : 'AI không phát hiện mục nào cần xóa/gộp tự động. Kiểm tra bảng phân loại từng mục bên dưới — bạn có thể đổi vai trò sang "Mục rác / NXB" hoặc "Chỉ đọc" nếu muốn dọn thêm.'}
            </p>
          </div>
        ) : null}

        {!hasAnyFindings ? (
          <div className="p-6 rounded-2xl border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)]/50 text-center space-y-2">
            <CheckCircle2 className="w-7 h-7 text-[var(--fc-study-success)] mx-auto" />
            <div className="text-sm font-extrabold text-[var(--fc-study-success-ink)]">
              {aiLastScanMeta
                ? 'Không có đề xuất xóa/gộp tự động nào theo phân loại hiện tại'
                : 'Cuốn sách này đã đạt chuẩn — không phát hiện lỗi cũ!'}
            </div>
            <p className="text-xs text-[var(--fc-study-success-ink)]">
              Không có mục Tác giả/NXB rác, không có bài tập giả, thứ tự mục lục và bìa sách đều hợp lệ.
            </p>
            {!showAllSectionsTable && report.totalSections > 0 ? (
              <button
                type="button"
                onClick={() => setShowAllSectionsTable(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[var(--fc-study-success-bg)]/70 border border-[var(--fc-study-success)]/35 text-[11px] font-bold text-[var(--fc-study-success-ink)]"
              >
                <span>
                  Xem bảng chi tiết {report.totalSections} mục để tự chỉnh thứ tự hoặc xóa bài tập từng mục
                </span>
              </button>
            ) : null}
          </div>
        ) : (
          <div className="space-y-3 max-h-[54vh] overflow-y-auto pr-1 clean-scroll">
            {/* 1. Author / Publisher / Copyright sections */}
            {report.metadataToDelete.length > 0 ? (
              <div className="rounded-xl border border-[var(--fc-study-error)]/25 bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-[var(--fc-study-error-bg)]/70 border-b border-[var(--fc-study-error)]/25 flex items-center justify-between text-xs font-extrabold text-[var(--fc-study-error)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Trash2 className="w-4 h-4 text-[var(--fc-study-error)]" />
                    <span>
                      1. Xóa mục Tác giả / Nhà xuất bản / Bản quyền (
                      {report.metadataToDelete.length})
                    </span>
                  </span>
                </div>
                <div className="divide-y divide-fc-divider">
                  {report.metadataToDelete.map((item) => {
                    const locked = item.safety.isRealStudentProtected;
                    const checked =
                      !locked && selectedDeleteMetaIds.has(item.section.id);
                    return (
                      <label
                        key={item.section.id}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                          locked
                            ? 'bg-[var(--fc-study-workspace)] opacity-75 cursor-not-allowed'
                            : 'hover:bg-[var(--fc-study-workspace)] cursor-pointer'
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
                            className="mt-0.5 rounded border-fc-control text-[var(--fc-study-error)]"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-[var(--fc-ui-text)]">
                              #{item.section.sort_order} • {item.section.title}
                            </div>
                            <div className="text-[11px] text-fc-muted">
                              {item.intentReason}
                            </div>
                          </div>
                        </div>
                        {locked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[10px] font-bold text-[var(--fc-study-pending)] shrink-0">
                            <Lock className="w-3 h-3" />
                            <span>
                              Bảo toàn bài của {item.safety.realStudentNames.join(', ')}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-[var(--fc-study-error)] shrink-0">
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
              <div className="rounded-xl border border-[var(--fc-study-pending)]/25 bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-[var(--fc-study-pending-bg)]/70 border-b border-[var(--fc-study-pending)]/25 flex items-center justify-between text-xs font-extrabold text-[var(--fc-study-pending)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Stethoscope className="w-4 h-4 text-[var(--fc-study-pending)]" />
                    <span>
                      2. Xóa bài tập tự sinh / bài tập giả không phù hợp (
                      {report.bogusActivitiesToDelete.length})
                    </span>
                  </span>
                </div>
                <div className="divide-y divide-fc-divider">
                  {report.bogusActivitiesToDelete.map((item) => {
                    const locked = item.safety.isRealStudentProtected;
                    const checked =
                      !locked && selectedDeleteBogusActIds.has(item.activity.id);
                    return (
                      <label
                        key={item.activity.id}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                          locked
                            ? 'bg-[var(--fc-study-workspace)] opacity-75 cursor-not-allowed'
                            : 'hover:bg-[var(--fc-study-workspace)] cursor-pointer'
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
                            className="mt-0.5 rounded border-fc-control text-[var(--fc-study-pending)]"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-[var(--fc-ui-text)]">
                              [{item.section.title}] → {item.activity.title || item.activity.instruction}
                            </div>
                            <div className="text-[11px] text-fc-muted">
                              {item.reason}
                            </div>
                          </div>
                        </div>
                        {locked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[10px] font-bold text-[var(--fc-study-pending)] shrink-0">
                            <Lock className="w-3 h-3" />
                            <span>
                              Bảo toàn bài của {item.safety.realStudentNames.join(', ')}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-[var(--fc-study-pending)] shrink-0">
                            Xóa bài tập giả
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* 2a. Upgrade misclassified Multiple Choice activities */}
            {report.multipleChoiceUpgrades.length > 0 ? (
              <div className="rounded-xl border border-[var(--fc-study-selected-border)] bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-[var(--fc-study-selected)]/70 border-b border-[var(--fc-study-selected-border)] flex items-center justify-between text-xs font-extrabold text-[var(--fc-ui-text)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[var(--fc-study-primary)]" />
                    <span>
                      Khôi phục bài Trắc nghiệm A/B/C/D (Multiple Choice) (
                      {report.multipleChoiceUpgrades.length})
                    </span>
                  </span>
                </div>
                <div className="divide-y divide-fc-divider">
                  {report.multipleChoiceUpgrades.map((item) => {
                    const locked = item.safety.isRealStudentProtected;
                    const checked =
                      !locked && selectedMcqUpgradeIds.has(item.activity.id);
                    return (
                      <label
                        key={item.activity.id}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                          locked
                            ? 'bg-[var(--fc-study-workspace)] opacity-75 cursor-not-allowed'
                            : 'hover:bg-[var(--fc-study-workspace)] cursor-pointer'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            disabled={locked}
                            checked={checked}
                            onChange={() =>
                              toggleSetItem(
                                setSelectedMcqUpgradeIds,
                                item.activity.id
                              )
                            }
                            className="mt-0.5 rounded border-fc-control text-[var(--fc-study-primary)]"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-[var(--fc-ui-text)]">
                              [{item.section.title}] →{' '}
                              {item.activity.title || item.activity.instruction}
                            </div>
                            <div className="text-[11px] text-fc-muted">
                              {item.reason} ({item.activity.activity_type} → multiple_choice)
                            </div>
                          </div>
                        </div>
                        {locked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[10px] font-bold text-[var(--fc-study-pending)] shrink-0">
                            <Lock className="w-3 h-3" />
                            <span>
                              Bảo toàn bài của {item.safety.realStudentNames.join(', ')}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-[var(--fc-study-primary)] shrink-0">
                            Nâng cấp Trắc nghiệm
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* 2b. Upgrade misclassified Matching activities into interactive card boards */}
            {report.matchingUpgrades.length > 0 ? (
              <div className="rounded-xl border border-[var(--fc-study-success)]/25 bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-[var(--fc-study-success-bg)]/70 border-b border-[var(--fc-study-success)]/25 flex items-center justify-between text-xs font-extrabold text-[var(--fc-study-success-ink)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[var(--fc-study-success)]" />
                    <span>
                      Nâng cấp sang thẻ Nối cặp tương tác (Matching) (
                      {report.matchingUpgrades.length})
                    </span>
                  </span>
                </div>
                <div className="divide-y divide-fc-divider">
                  {report.matchingUpgrades.map((item) => {
                    const locked = item.safety.isRealStudentProtected;
                    const checked =
                      !locked && selectedMatchingUpgradeIds.has(item.activity.id);
                    return (
                      <label
                        key={item.activity.id}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                          locked
                            ? 'bg-[var(--fc-study-workspace)] opacity-75 cursor-not-allowed'
                            : 'hover:bg-[var(--fc-study-workspace)] cursor-pointer'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            disabled={locked}
                            checked={checked}
                            onChange={() =>
                              toggleSetItem(
                                setSelectedMatchingUpgradeIds,
                                item.activity.id
                              )
                            }
                            className="mt-0.5 rounded border-fc-control text-[var(--fc-study-success)]"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-[var(--fc-ui-text)]">
                              [{item.section.title}] →{' '}
                              {item.activity.title || item.activity.instruction}
                            </div>
                            <div className="text-[11px] text-fc-muted">
                              {item.reason} ({item.activity.activity_type} → matching)
                            </div>
                          </div>
                        </div>
                        {locked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[10px] font-bold text-[var(--fc-study-pending)] shrink-0">
                            <Lock className="w-3 h-3" />
                            <span>
                              Bảo toàn bài của {item.safety.realStudentNames.join(', ')}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-[var(--fc-study-success-ink)] shrink-0">
                            Nâng cấp Matching
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* 2c. Upgrade misclassified Word Square activities into interactive Word Search grids */}
            {report.wordSearchUpgrades.length > 0 ? (
              <div className="rounded-xl border border-[var(--fc-study-success)]/25 bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-[var(--fc-study-success-bg)]/70 border-b border-[var(--fc-study-success)]/25 flex items-center justify-between text-xs font-extrabold text-[var(--fc-study-success-ink)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[var(--fc-study-success)]" />
                    <span>
                      Nâng cấp bài Word Square sang Ô chữ Word Search tương tác (
                      {report.wordSearchUpgrades.length})
                    </span>
                  </span>
                </div>
                <div className="divide-y divide-fc-divider">
                  {report.wordSearchUpgrades.map((item) => {
                    const locked = item.safety.isRealStudentProtected;
                    const checked =
                      !locked && selectedWordSearchUpgradeIds.has(item.activity.id);
                    return (
                      <label
                        key={item.activity.id}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                          locked
                            ? 'bg-[var(--fc-study-workspace)] opacity-75 cursor-not-allowed'
                            : 'hover:bg-[var(--fc-study-workspace)] cursor-pointer'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            disabled={locked}
                            checked={checked}
                            onChange={() =>
                              toggleSetItem(
                                setSelectedWordSearchUpgradeIds,
                                item.activity.id
                              )
                            }
                            className="mt-0.5 rounded border-fc-control text-[var(--fc-study-success)]"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-[var(--fc-ui-text)]">
                              [{item.section.title}] →{' '}
                              {item.activity.title || item.activity.instruction}
                            </div>
                            <div className="text-[11px] text-fc-muted">
                              {item.reason}
                            </div>
                          </div>
                        </div>
                        {locked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[10px] font-bold text-[var(--fc-study-pending)] shrink-0">
                            <Lock className="w-3 h-3" />
                            <span>
                              Bảo toàn bài của {item.safety.realStudentNames.join(', ')}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-[var(--fc-study-success-ink)] shrink-0">
                            Nâng cấp Word Search
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* 2d. Extract Matching & Word Search lying inside Vocabulary / Before Reading markdown */}
            {report.sectionVocabExtractions.length > 0 ? (
              <div className="rounded-xl border border-[var(--fc-study-selected-border)] bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-[var(--fc-study-selected)]/70 border-b border-[var(--fc-study-selected-border)] flex items-center justify-between text-xs font-extrabold text-[var(--fc-ui-text)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[var(--fc-study-primary)]" />
                    <span>
                      Tách bài Matching / Word Search nằm trong văn bản (
                      {report.sectionVocabExtractions.length})
                    </span>
                  </span>
                </div>
                <div className="divide-y divide-fc-divider">
                  {report.sectionVocabExtractions.map((item) => {
                    const locked = item.safety.isRealStudentProtected;
                    const checked =
                      !locked && selectedVocabExtractSecIds.has(item.section.id);
                    return (
                      <label
                        key={item.section.id}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                          locked
                            ? 'bg-[var(--fc-study-workspace)] opacity-75 cursor-not-allowed'
                            : 'hover:bg-[var(--fc-study-workspace)] cursor-pointer'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            disabled={locked}
                            checked={checked}
                            onChange={() =>
                              toggleSetItem(
                                setSelectedVocabExtractSecIds,
                                item.section.id
                              )
                            }
                            className="mt-0.5 rounded border-fc-control text-[var(--fc-study-primary)]"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-[var(--fc-ui-text)]">
                              [{item.section.title}]
                            </div>
                            <div className="text-[11px] text-fc-muted">
                              {item.reason} ({item.activitiesToCreate.length} hoạt động)
                            </div>
                          </div>
                        </div>
                        {locked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[10px] font-bold text-[var(--fc-study-pending)] shrink-0">
                            <Lock className="w-3 h-3" />
                            <span>
                              Bảo toàn bài của {item.safety.realStudentNames.join(', ')}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-[var(--fc-study-primary)] shrink-0">
                            Tách bài tập ngay
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* 2e. Extract Comprehension / Exercise activities missing on 0-activity sections */}
            {report.sectionExerciseExtractions.length > 0 ? (
              <div className="rounded-xl border border-[var(--fc-study-success)]/25 bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-[var(--fc-study-success-bg)]/70 border-b border-[var(--fc-study-success)]/25 flex items-center justify-between text-xs font-extrabold text-[var(--fc-study-success-ink)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[var(--fc-study-success)]" />
                    <span>
                      Tách bài tập Comprehension / Trắc nghiệm từ mục chưa có hoạt động (
                      {report.sectionExerciseExtractions.length})
                    </span>
                  </span>
                </div>
                <div className="divide-y divide-fc-divider">
                  {report.sectionExerciseExtractions.map((item) => {
                    const locked = item.safety.isRealStudentProtected;
                    const checked =
                      !locked && selectedExerciseExtractSecIds.has(item.section.id);
                    return (
                      <label
                        key={item.section.id}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                          locked
                            ? 'bg-[var(--fc-study-workspace)] opacity-75 cursor-not-allowed'
                            : 'hover:bg-[var(--fc-study-workspace)] cursor-pointer'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            disabled={locked}
                            checked={checked}
                            onChange={() =>
                              toggleSetItem(
                                setSelectedExerciseExtractSecIds,
                                item.section.id
                              )
                            }
                            className="mt-0.5 rounded border-fc-control text-[var(--fc-study-success)]"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-[var(--fc-ui-text)]">
                              [{item.section.title}]
                            </div>
                            <div className="text-[11px] text-fc-muted">
                              {item.reason}
                            </div>
                          </div>
                        </div>
                        {locked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[10px] font-bold text-[var(--fc-study-pending)] shrink-0">
                            <Lock className="w-3 h-3" />
                            <span>
                              Bảo toàn bài của {item.safety.realStudentNames.join(', ')}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-[var(--fc-study-success-ink)] shrink-0">
                            Tách bài tập ngay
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
              <div className="rounded-xl border border-[var(--fc-study-selected-border)] bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-[var(--fc-study-selected)]/70 border-b border-[var(--fc-study-selected-border)] flex items-center justify-between text-xs font-extrabold text-[var(--fc-ui-text)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-[var(--fc-study-primary)]" />
                    <span>
                      3. Ghép bài tập Chapter Check tách rời vào đúng chương (
                      {report.chapterPairMerges.length})
                    </span>
                  </span>
                </div>
                <div className="divide-y divide-fc-divider">
                  {report.chapterPairMerges.map((pair) => {
                    const locked = pair.safety.isRealStudentProtected;
                    const checked =
                      !locked && selectedMergeSecIds.has(pair.exerciseSection.id);
                    return (
                      <label
                        key={pair.exerciseSection.id}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                          locked
                            ? 'bg-[var(--fc-study-workspace)] opacity-85 cursor-not-allowed'
                            : 'hover:bg-[var(--fc-study-workspace)] cursor-pointer'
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
                            className="mt-0.5 rounded border-fc-control text-[var(--fc-study-primary)]"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-[var(--fc-ui-text)]">
                              &ldquo;{pair.exerciseSection.title}&rdquo; ({pair.activitiesCount} bài tập) → &ldquo;{pair.targetStorySection.title}&rdquo;
                            </div>
                            <div className="text-[11px] text-fc-muted">
                              {locked
                                ? `Đã có bài làm của ${pair.safety.realStudentNames.join(', ')} → giữ nguyên ID và chỉ dời lên sát sau "${pair.targetStorySection.title}" ở bước Sắp xếp thứ tự.`
                                : `Chuyển toàn bộ bài tập vào cột Phải của "${pair.targetStorySection.title}" và xóa mục vỏ thừa.`}
                            </div>
                          </div>
                        </div>
                        {locked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fc-selected border border-[var(--fc-study-primary)]/45 text-[10px] font-bold text-[var(--fc-ui-text)] shrink-0">
                            <Lock className="w-3 h-3" />
                            <span>Chỉ dời vị trí</span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-[var(--fc-study-primary)] shrink-0">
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
              <div className="rounded-xl border border-fc-selected-border bg-white overflow-hidden">
                <label className="px-3.5 py-3 flex items-start gap-2.5 text-xs cursor-pointer hover:bg-fc-selected/40">
                  <input
                    type="checkbox"
                    checked={applyReorder}
                    onChange={(e) => setApplyReorder(e.target.checked)}
                    className="mt-0.5 rounded border-fc-control text-fc-primary"
                  />
                  <div className="space-y-1 flex-1">
                    <div className="font-extrabold text-fc-pressed flex items-center gap-1.5">
                      <ArrowDownUp className="w-4 h-4 text-fc-primary" />
                      <span>
                        4. Sắp xếp lại thứ tự mục lục chuẩn (100% an toàn, giữ nguyên ID &amp; bài làm)
                      </span>
                    </div>
                    <div className="text-[11px] text-fc-muted">
                      {report.isBackLoadedBook
                        ? `Đưa Before Reading / Think Ahead lên trước Chapter 1, ghép/dời bài tập liên chương sát sau chương tương ứng, đưa After Reading / Project / Glossary về cuối. (${report.reorderPlan.movedTitles.length} mục đổi vị trí).`
                        : `Đưa mục Giới thiệu / The Characters / Introduction về đúng đầu sách (trước bài tập & Chapter 1), giữ nguyên trật tự các chương còn lại. (${report.reorderPlan.movedTitles.length} mục đổi vị trí).`}
                    </div>
                  </div>
                </label>
              </div>
            ) : null}

            {/* 5. Trim inline exercises from story text */}
            {report.storyTrims.length > 0 ? (
              <div className="rounded-xl border border-fc-success/30 bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-fc-success-bg/70 border-b border-fc-success/30 text-xs font-extrabold text-fc-success-ink flex items-center gap-1.5">
                  <Scissors className="w-4 h-4 text-fc-success" />
                  <span>
                    5. Cắt phần bài tập dính cuối cột Truyện ({report.storyTrims.length} chương, an toàn 100%)
                  </span>
                </div>
                <div className="divide-y divide-fc-divider">
                  {report.storyTrims.map((trim) => (
                    <label
                      key={trim.section.id}
                      className="px-3.5 py-2.5 flex items-start gap-2.5 text-xs cursor-pointer hover:bg-[var(--fc-study-workspace)]"
                    >
                      <input
                        type="checkbox"
                        checked={selectedTrimSecIds.has(trim.section.id)}
                        onChange={() =>
                          toggleSetItem(setSelectedTrimSecIds, trim.section.id)
                        }
                        className="mt-0.5 rounded border-fc-control text-fc-success"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-bold text-[var(--fc-ui-text)]">
                          {trim.section.title} (gỡ {trim.removedWordCount} từ phần câu hỏi → còn {trim.newWordCount} từ truyện thuần)
                        </div>
                        <div className="text-[11px] font-mono text-fc-muted truncate">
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
              <div className="rounded-xl border border-fc-selected-border bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-fc-selected/70 border-b border-fc-selected-border text-xs font-extrabold text-fc-pressed flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-fc-primary" />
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
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-fc-text cursor-pointer">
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
                        className="rounded border-fc-control text-fc-primary"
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
                                ? 'border-fc-primary ring-2 ring-fc-selected-border scale-105'
                                : 'border-[var(--fc-ui-divider)] hover:border-fc-primary'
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

        {/* Full Per-Section AI & Rule Audit Table */}
        {showAllSectionsTable && report.sectionAudits.length > 0 ? (
          <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white overflow-hidden">
            <div className="px-3.5 py-2.5 bg-[var(--fc-study-workspace)] border-b border-[var(--fc-ui-divider)] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-fc-text">
                📋 Bảng rà soát chi tiết toàn bộ {report.sectionAudits.length} mục
              </span>
              <span className="text-[11px] text-fc-muted">
                Đổi vai trò sang &ldquo;Mục rác / NXB&rdquo; hoặc &ldquo;Chỉ đọc&rdquo; nếu muốn đưa vào danh sách dọn dẹp ở trên.
              </span>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-fc-divider clean-scroll">
              {report.sectionAudits.map((row, idx) => (
                <div
                  key={row.section.id}
                  className="px-3.5 py-2 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 text-xs hover:bg-[var(--fc-study-workspace)]/70"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-fc-muted tabular-nums">
                        #{idx + 1}
                      </span>
                      <span className="font-bold text-[var(--fc-ui-text)] truncate">
                        {row.section.title}
                      </span>
                      {row.safety.isRealStudentProtected ? (
                        <span
                          title={`Khóa bảo vệ bài làm của ${row.safety.realStudentNames.join(', ')}`}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[10px] font-bold text-[var(--fc-study-primary)]"
                        >
                          <Lock className="w-2.5 h-2.5" />
                          <span>Đã có bài làm</span>
                        </span>
                      ) : null}
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border ${
                          row.source === 'ai'
                            ? 'bg-[var(--fc-study-selected)] border-[var(--fc-study-selected-border)] text-[var(--fc-study-primary)]'
                            : row.source === 'manual'
                              ? 'bg-[var(--fc-study-pending-bg)] border-[var(--fc-study-pending)]/25 text-[var(--fc-study-pending)]'
                              : 'bg-fc-workspace border-[var(--fc-ui-divider)] text-fc-muted'
                        }`}
                      >
                        {row.source === 'ai'
                          ? '🤖 AI'
                          : row.source === 'manual'
                            ? '✋ GV chỉnh'
                            : '⚙️ Quy tắc'}
                      </span>
                    </div>
                    <div className="text-[11px] text-fc-muted flex flex-wrap items-center gap-2">
                      <span>
                        {row.wordCount} từ • {row.activitiesCount} bài tập
                      </span>
                      <span>•</span>
                      <span className="text-fc-muted">{row.reason}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {row.activitiesCount > 0 && !row.safety.isRealStudentProtected ? (
                      <button
                        type="button"
                        disabled={Boolean(clearingSectionActsId) || applying}
                        onClick={() => void handleClearSectionActivities(row)}
                        title="Xóa toàn bộ bài tập tự sinh ở mục này để học sinh chỉ đọc văn bản sạch"
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[var(--fc-study-error-bg)] hover:bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-[11px] font-bold text-[var(--fc-study-error)] disabled:opacity-40"
                      >
                        {clearingSectionActsId === row.section.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Trash2 className="w-3 h-3" />
                        )}
                        <span>Xóa {row.activitiesCount} BT</span>
                      </button>
                    ) : null}
                    <div className="inline-flex items-center rounded-lg border border-[var(--fc-ui-divider)] bg-white overflow-hidden">
                      <button
                        type="button"
                        disabled={idx === 0 || Boolean(reorderingRowId) || applying}
                        onClick={() => void handleMoveAuditSection(idx, -1)}
                        title="Đẩy mục này lên"
                        className="p-1.5 text-fc-muted hover:bg-fc-workspace disabled:opacity-30"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={
                          idx === report.sectionAudits.length - 1 ||
                          Boolean(reorderingRowId) ||
                          applying
                        }
                        onClick={() => void handleMoveAuditSection(idx, 1)}
                        title="Đẩy mục này xuống"
                        className="p-1.5 border-l border-[var(--fc-ui-divider)] text-fc-muted hover:bg-fc-workspace disabled:opacity-30"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                    <select
                      value={row.resolvedIntent}
                      onChange={(e) =>
                        handleOverrideSectionIntent(
                          row.section.id,
                          e.target.value as SectionPedagogicalIntent
                        )
                      }
                      className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold shrink-0 ${
                        row.resolvedIntent === 'metadata_skip'
                          ? 'bg-[var(--fc-study-error-bg)] border-[var(--fc-study-error)]/35 text-[var(--fc-study-error)]'
                          : row.resolvedIntent === 'read_only_reference'
                            ? 'bg-[var(--fc-study-pending-bg)] border-[var(--fc-study-pending)]/30 text-[var(--fc-study-pending)]'
                            : row.resolvedIntent === 'exercise_block'
                              ? 'bg-[var(--fc-study-selected)] border-[var(--fc-study-primary)]/45 text-[var(--fc-ui-text)]'
                              : 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/35 text-[var(--fc-study-success-ink)]'
                      }`}
                    >
                      <option value="story_chapter">📖 Chương truyện</option>
                      <option value="exercise_block">📝 Khối bài tập</option>
                      <option value="read_only_reference">👁️ Chỉ đọc (xóa bài tập giả)</option>
                      <option value="metadata_skip">🗑️ Mục rác / NXB (xóa mục)</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--fc-ui-divider)]">
          <span className="text-xs text-fc-muted font-semibold">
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
              className="px-4 py-2 rounded-xl border border-fc-control text-xs font-bold text-fc-text hover:bg-[var(--fc-study-workspace)]"
            >
              Đóng
            </button>
            {hasAnyFindings ? (
              <button
                type="button"
                disabled={applying || totalSelectedActions === 0}
                onClick={() => void handleApplySelectedFixes()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-xs font-bold text-white disabled:opacity-50"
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
