import { buildReadingGradingIndex } from './reading/readingGradingIndex';
import type { ReadingBookRecord } from '../../types';
import { isReadingSubmissionCompletedByStudent } from '../../utils/progressStatusHelpers';
import React, { useMemo } from 'react';
import { dataService } from '../../services/dataService';
import { extractReadingFeedbackPreview, feedbackReceiptService } from '../../services/modules/feedbackReceiptService';
import { ReadingActivityRecord, ReadingManualEvaluationEntry, ReadingSectionRecord, ReadingSubmissionRecord, ReadingTeacherItemNotesMap, WorkspaceSnapshot } from '../../types';
import { buildStudentHubLink } from '../../utils/routing';
import { computeAverageReadingWpm } from '../../utils/readingWpmHelper';
import { getReadingWorkflowMeta, isSubmissionRedoResubmitted, setReadingWorkflowMeta } from '../../utils/readingFeedbackCodec';
import { getLocalReviewedAt } from '../../services/modules/inboxReviewService';
import { READING_SECTION_REVIEWED_KEY, auditReadingSubmissionPendingParts, setActivityExplicitlyGraded } from '../../utils/pendingGradingAuditor';
import { getReadingGradeDraftKey } from './reading/TeacherReadingGradingModal';
import type { StudentRecord } from '../../types/index';

interface Options {
  submissions: ReadingSubmissionRecord[];
  setFeedbackDraft: React.Dispatch<React.SetStateAction<string>>;
  setItemNotesDraft: React.Dispatch<React.SetStateAction<ReadingTeacherItemNotesMap>>;
  setManualEvaluationsDraft: React.Dispatch<React.SetStateAction<Record<string, ReadingManualEvaluationEntry>>>;
  setReviewCell: React.Dispatch<React.SetStateAction<{ studentId: string; sectionId: string; focusActivityId?: string | null | undefined; } | null>>;
  selectedBook: ReadingBookRecord | null;
  workspace: WorkspaceSnapshot;
  bookSections: ReadingSectionRecord[];
  onNotify: (msg: string, type?: "success" | "info" | "error" | undefined) => void;
  reviewCell: { studentId: string; sectionId: string; focusActivityId?: string | null | undefined; } | null;
  activities: ReadingActivityRecord[];
  setSavingReview: React.Dispatch<React.SetStateAction<boolean>>;
  itemNotesDraft: ReadingTeacherItemNotesMap;
  feedbackDraft: string;
  manualEvaluationsDraft: Record<string, ReadingManualEvaluationEntry>;
  worksheetId: string | null | undefined;
  onReloadWorkspace: (tables?: readonly string[] | undefined) => Promise<void>;
  trackedStudents: StudentRecord[];
  setResetConfirmOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useReadingGrading({ submissions, setFeedbackDraft, setItemNotesDraft, setManualEvaluationsDraft, setReviewCell,
  selectedBook, workspace, bookSections, onNotify, reviewCell, activities, setSavingReview,
  itemNotesDraft, feedbackDraft, manualEvaluationsDraft, worksheetId, onReloadWorkspace,
  trackedStudents, setResetConfirmOpen }: Options) {
  const bookId = selectedBook?.id;
  const gradingIndex = useMemo(
    () => buildReadingGradingIndex(bookId, submissions, activities),
    [bookId, submissions, activities]
  );

  const openReviewDrawer = (
    studentId: string,
    sectionId: string,
    focusActivityId?: string | null
  ) => {
    const sub = submissions.find(
      (s) => s.student_id === studentId && s.section_id === sectionId
    );
    setFeedbackDraft(sub?.teacher_feedback ?? '');
    setItemNotesDraft(sub?.teacher_item_notes ?? {});
    setManualEvaluationsDraft(sub?.manual_evaluations ?? {});
    setReviewCell({ studentId, sectionId, focusActivityId: focusActivityId ?? null });
  };

  const handleCopyZaloProgress = (stuId: string) => {
    if (!selectedBook) return;
    const stu = workspace.students.find((s) => s.id === stuId);
    if (!stu) return;
    const stuSubs = gradingIndex.forStudent(stu.id).filter(isReadingSubmissionCompletedByStudent);
    const totalAutoScore = stuSubs.reduce((sum, s) => sum + (s.auto_score ?? 0), 0);
    const totalAutoPossible = stuSubs.reduce((sum, s) => sum + (s.auto_total ?? 0), 0);
    const avgPct =
      totalAutoPossible > 0
        ? `${Math.round((totalAutoScore / totalAutoPossible) * 100)}% (${totalAutoScore}/${totalAutoPossible} câu tự động)`
        : 'Đang cập nhật';
    const latestNote =
      stuSubs
        .filter((s) => s.teacher_feedback?.trim())
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]
        ?.teacher_feedback ?? '';
    const avgWpm = computeAverageReadingWpm(stuSubs);

    const msg =
      `📚 Báo cáo Đọc mở rộng (${selectedBook.title}) — Học sinh: ${stu.name}\n` +
      `• Tiến độ hoàn thành: ${stuSubs.length}/${bookSections.length} mục\n` +
      `• Kết quả bài tập đọc hiểu: ${avgPct}\n` +
      (avgWpm > 0 ? `• Tốc độ đọc trung bình: ${avgWpm} WPM\n` : '') +
      (latestNote ? `• Nhận xét của giáo viên: ${latestNote}\n` : '') +
      `• Link tự học tiếp: ${buildStudentHubLink()} (PIN: ${stu.pin_code})`;

    navigator.clipboard
      ?.writeText(msg)
      .then(() => onNotify(`Đã copy báo cáo đọc sách của ${stu.name} để gửi Zalo!`))
      .catch(() => onNotify(msg, 'info'));
  };

  // Active Review Drawer Computed Data
  const activeReviewStudent = reviewCell
    ? workspace.students.find((s) => s.id === reviewCell.studentId) ?? null
    : null;
  const activeReviewSection = reviewCell
    ? bookSections.find((s) => s.id === reviewCell.sectionId) ?? null
    : null;
  const activeReviewSub: ReadingSubmissionRecord | null = reviewCell
    ? submissions.find(
        (s) =>
          s.student_id === reviewCell.studentId && s.section_id === reviewCell.sectionId
      ) ?? null
    : null;
  const activeReviewActivities = useMemo(
    () =>
      reviewCell
        ? activities
            .filter((a) => a.section_id === reviewCell.sectionId)
            .sort((a, b) => a.sort_order - b.sort_order)
        : [],
    [activities, reviewCell]
  );

  const handleSaveTeacherReview = async (options?: {
    redoRequired?: boolean;
    markAllRemainingGraded?: boolean;
    keepPendingPartial?: boolean;
    overrideItemNotes?: ReadingTeacherItemNotesMap;
    manualEvaluations?: Record<string, ReadingManualEvaluationEntry>;
  }) => {
    if (!activeReviewSub) return;
    setSavingReview(true);
    const redoRequired = Boolean(options?.redoRequired);
    const prevMeta = getReadingWorkflowMeta(itemNotesDraft);
    const nowIso = new Date().toISOString();
    let workingNotes: ReadingTeacherItemNotesMap = {
      ...(options?.overrideItemNotes ?? itemNotesDraft),
    };
    const activeAudit = auditReadingSubmissionPendingParts(
      { ...activeReviewSub, teacher_item_notes: workingNotes, teacher_feedback: feedbackDraft },
      activeReviewActivities,
      getLocalReviewedAt('reading', activeReviewSub.id)
    );
    if (options?.markAllRemainingGraded) {
      for (const actId of activeAudit.ungradedActivityIds) {
        workingNotes = setActivityExplicitlyGraded(workingNotes, actId, true);
      }
      workingNotes[READING_SECTION_REVIEWED_KEY] = nowIso;
    } else if (!options?.keepPendingPartial && activeAudit.answeredOpenCount === 0) {
      workingNotes[READING_SECTION_REVIEWED_KEY] = nowIso;
    }

    const nextNotes = setReadingWorkflowMeta(workingNotes, {
      redo_required: redoRequired,
      requested_at: redoRequired ? nowIso : prevMeta?.requested_at,
      resolved_at: redoRequired ? undefined : nowIso,
    });
    const nextManualEvaluations =
      options?.manualEvaluations ?? manualEvaluationsDraft;
    try {
      await dataService.reviewReadingSubmission({
        submissionId: activeReviewSub.id,
        teacherFeedback: feedbackDraft,
        teacherItemNotes: nextNotes,
        manualEvaluations: nextManualEvaluations,
        gradingStatus: options?.keepPendingPartial
          ? 'pending_review'
          : 'teacher_graded',
        redoRequired,
      });
      let notifError: string | null = null;
      if (!options?.keepPendingPartial) {
        const preview =
          extractReadingFeedbackPreview(feedbackDraft, nextNotes) ||
          (redoRequired
            ? 'Thầy/cô yêu cầu em xem sửa lỗi & viết lại câu chuẩn.'
            : worksheetId
              ? 'Thầy/cô đã chấm và nhận xét phiếu bài tập này.'
              : 'Thầy/cô đã chấm và nhận xét phần đọc mở rộng này.');
        const notifTitle =
          selectedBook && activeReviewSection
            ? `${selectedBook.title} · ${activeReviewSection.title}`
            : activeReviewSection?.title || selectedBook?.title || 'Đọc mở rộng';
        try {
          await feedbackReceiptService.notifyStudentOfTeacherFeedback({
            studentId: activeReviewSub.student_id,
            moduleType: 'reading',
            sourceId: activeReviewSub.id,
            containerId: selectedBook?.id ?? activeReviewSub.book_id,
            sectionKey: activeReviewSub.section_id,
            title: notifTitle,
            summaryPreview: preview,
            requiresRedo: redoRequired,
          });
        } catch (err) {
          notifError = err instanceof Error ? err.message : 'Không thể gửi thông báo.';
        }
      }
      try {
        window.localStorage.removeItem(getReadingGradeDraftKey(activeReviewSub.id));
      } catch {
        // ignore
      }
      await onReloadWorkspace();
      onNotify(
        notifError
          ? `Đã lưu bài chấm nhưng gửi thông báo lỗi: ${notifError}`
          : redoRequired
            ? 'Đã đánh dấu Yêu cầu HS sửa lại câu sai & gửi phản hồi!'
            : options?.keepPendingPartial
              ? 'Đã lưu tạm bản nháp (chưa gửi thông báo cho học sinh).'
              : 'Đã hoàn tất chấm & gửi phản hồi cho học sinh!',
        notifError ? 'error' : 'success'
      );
      setReviewCell(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi lưu nhận xét.', 'error');
    } finally {
      setSavingReview(false);
    }
  };

  // Speed-Grading Queue across tracked students & sections in the selected book
  const gradingQueue = useMemo(() => {
    if (!selectedBook) return [];
    const list: Array<{ studentId: string; sectionId: string; needsReview: boolean }> = [];
    for (const stu of trackedStudents) {
      for (const sec of bookSections) {
        const sub = gradingIndex.forQueue(stu.id, sec.id);
        if (!sub) continue;
        const secActs = gradingIndex.forSection(sec.id);
        const audit = auditReadingSubmissionPendingParts(
          sub,
          secActs,
          getLocalReviewedAt('reading', sub.id)
        );
        if (audit.state === 'not_submitted') continue;
        list.push({
          studentId: stu.id,
          sectionId: sec.id,
          needsReview: audit.isPending || isSubmissionRedoResubmitted(sub),
        });
      }
    }
    return list;
  }, [selectedBook, trackedStudents, bookSections, gradingIndex]);

  const currentQueueIdx = reviewCell
    ? gradingQueue.findIndex(
        (q) =>
          q.studentId === reviewCell.studentId && q.sectionId === reviewCell.sectionId
      )
    : -1;

  const prevQueueCell =
    currentQueueIdx > 0 ? gradingQueue[currentQueueIdx - 1] : null;

  const pendingQueueItems = gradingQueue.filter(
    (q) =>
      q.needsReview &&
      !(
        reviewCell &&
        q.studentId === reviewCell.studentId &&
        q.sectionId === reviewCell.sectionId
      )
  );
  const nextPendingQueueCell =
    (currentQueueIdx >= 0
      ? gradingQueue
          .slice(currentQueueIdx + 1)
          .find((q) => q.needsReview) ??
        gradingQueue
          .slice(0, currentQueueIdx)
          .find((q) => q.needsReview)
      : pendingQueueItems[0]) ??
    (currentQueueIdx >= 0 && currentQueueIdx < gradingQueue.length - 1
      ? gradingQueue[currentQueueIdx + 1]
      : null);

  const handleResetSubmission = async () => {
    if (!reviewCell) return;
    try {
      await dataService.resetReadingSubmission(reviewCell.studentId, reviewCell.sectionId);
      await onReloadWorkspace();
      setResetConfirmOpen(false);
      setReviewCell(null);
      onNotify('Đã đặt lại dữ liệu mục này của học sinh.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể reset mục này.', 'error');
    }
  };

  return { gradingIndex, gradingQueue, openReviewDrawer, handleCopyZaloProgress, activeReviewStudent, activeReviewSection,
    activeReviewSub, activeReviewActivities, prevQueueCell, nextPendingQueueCell, pendingQueueItems,
    handleSaveTeacherReview, handleResetSubmission };
}
