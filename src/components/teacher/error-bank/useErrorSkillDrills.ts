import React, { useMemo } from 'react';
import { getTagLabel } from '../../../constants/errorTaxonomy';
import { AssignmentRecord, AssignmentTrack, ErrorBankRecord, ErrorTagId, QuestionRecord, StudentRecord, StudentTagAttemptRecord, StudentTagMasteryRecord, SubmissionAnswerRecord, SubmissionRecord, TagMasteryStatus } from '../../../types';
import type { DraftQuestionInput } from '../../../utils/bulkParser';
import { classifyQuestionTargetTags } from '../../../utils/errorAutoTagger';
import { recomputeAllStudentTagMastery } from '../../../utils/transferMasteryEngine';

interface Options {
  activeStudent: StudentRecord | null;
  studentTagAttempts: StudentTagAttemptRecord[];
  errorBank: ErrorBankRecord[];
  studentTagMastery: StudentTagMasteryRecord[];
  submissions: SubmissionRecord[];
  submissionAnswers: SubmissionAnswerRecord[];
  activeStudentErrors: ErrorBankRecord[];
  assignments: AssignmentRecord[];
  questions: QuestionRecord[];
  onNotify: ((msg: string, type?: "success" | "info" | "error" | undefined) => void) | undefined;
  onCreateAssignment: ((assignment: Omit<AssignmentRecord, "id" | "created_at">, questions: DraftQuestionInput[]) => Promise<AssignmentRecord>) | undefined;
  setCreatingTransferTag: React.Dispatch<React.SetStateAction<string | null>>;
  resolveActiveTrackForDrill: (items: ErrorBankRecord[]) => AssignmentTrack;
  setUnlockBusyId: React.Dispatch<React.SetStateAction<string | null>>;
  onUnlockErrorReviewEarly: ((errorId: string) => Promise<void>) | undefined;
  onUpdateErrorItem: (id: string, patch: Partial<ErrorBankRecord>) => Promise<void>;
}

export function useErrorSkillDrills({ activeStudent, studentTagAttempts, errorBank, studentTagMastery, submissions, submissionAnswers,
  activeStudentErrors, assignments, questions, onNotify, onCreateAssignment, setCreatingTransferTag,
  resolveActiveTrackForDrill, setUnlockBusyId, onUnlockErrorReviewEarly, onUpdateErrorItem }: Options) {
  const activeTagMasteries = useMemo(() => {
    if (!activeStudent) return [];
    const { tagMasteries } = recomputeAllStudentTagMastery(
      activeStudent.id,
      studentTagAttempts,
      errorBank,
      studentTagMastery
    );
    const rankOrder: Record<TagMasteryStatus, number> = {
      relapsed: 0,
      weak: 1,
      resolved_only: 2,
      in_transfer: 3,
      mastered: 4,
    };
    return tagMasteries.toSorted(
      (a, b) =>
        rankOrder[a.status] - rankOrder[b.status] ||
        b.unseen_wrong_count - a.unseen_wrong_count
    );
  }, [activeStudent, studentTagAttempts, errorBank, studentTagMastery]);

  const seenQuestionIdsForActiveStudent = useMemo(() => {
    const ids = new Set<string>();
    if (!activeStudent) return ids;
    const stuSubIds = new Set(
      submissions.filter((s) => s.student_id === activeStudent.id).map((s) => s.id)
    );
    for (const sa of submissionAnswers) {
      if (stuSubIds.has(sa.submission_id)) ids.add(sa.question_id);
    }
    for (const eb of activeStudentErrors) {
      if (eb.question_id) ids.add(eb.question_id);
    }
    return ids;
  }, [activeStudent, submissions, submissionAnswers, activeStudentErrors]);

  const unseenQuestionsByTag = useMemo(() => {
    const map = new Map<ErrorTagId, QuestionRecord[]>();
    if (!activeStudent) return map;
    const publishedAssignIds = new Set(
      assignments
        .filter((a) => (a.status ?? 'published') === 'published')
        .map((a) => a.id)
    );
    for (const q of questions) {
      if (!publishedAssignIds.has(q.assignment_id)) continue;
      if (seenQuestionIdsForActiveStudent.has(q.id)) continue;
      const tags = classifyQuestionTargetTags(q);
      for (const t of tags) {
        const arr = map.get(t) ?? [];
        arr.push(q);
        map.set(t, arr);
      }
    }
    return map;
  }, [activeStudent, assignments, questions, seenQuestionIdsForActiveStudent]);

  const handleBuildUnseenSkillDrill = async (tagId: ErrorTagId) => {
    if (!activeStudent) return;
    const candidates = (unseenQuestionsByTag.get(tagId) ?? []).slice(0, 10);
    if (candidates.length === 0) {
      onNotify?.(
        `Chưa có câu hỏi MỚI (chưa từng làm) nào khớp kỹ năng "${getTagLabel(tagId)}" trong Ngân hàng đề. Hãy thêm đề mới ở tab Đề luyện tập.`,
        'info'
      );
      return;
    }
    if (!onCreateAssignment) {
      onNotify?.(
        `Tìm thấy ${candidates.length} câu hỏi MỚI cho kỹ năng "${getTagLabel(tagId)}" nhưng chưa kết nối tạo đề trực tiếp.`,
        'info'
      );
      return;
    }
    setCreatingTransferTag(tagId);
    try {
      const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
      await onCreateAssignment(
        {
          code: `XFER-${rnd}`,
          title: `Bài luyện mới · ${getTagLabel(tagId)} (${candidates.length} câu)`,
          type: 'mini_test',
          status: 'draft',
          track: resolveActiveTrackForDrill(activeStudentErrors),
          module_type: 'standard_exam',
          student_id: activeStudent.id,
          assigned_student_ids: [activeStudent.id],
          time_limit_minutes: Math.max(8, candidates.length * 2),
          show_result_immediately: true,
        },
        candidates.map((q) => ({
          part: q.part,
          group_id: q.group_id ?? null,
          source_label: q.source_label,
          passage_text: q.passage_text ?? null,
          audio_script: q.audio_script ?? null,
          audio_url: q.audio_url ?? null,
          question_text: q.question_text,
          options: q.options,
          correct_option: q.correct_option,
          explanation: q.explanation,
          evidence_sentence: q.evidence_sentence ?? null,
          target_tags: q.target_tags?.length ? q.target_tags : [tagId],
        }))
      );
      onNotify?.(
        `Đã tạo bản nháp bài luyện mới (${candidates.length} câu) cho kỹ năng "${getTagLabel(tagId)}". Hãy kiểm tra ở Kho đề trước khi giao cho học sinh!`,
        'success'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể tạo bài luyện mới.',
        'error'
      );
    } finally {
      setCreatingTransferTag(null);
    }
  };

  const handleUnlockEarly = async (item: ErrorBankRecord) => {
    setUnlockBusyId(item.id);
    try {
      if (onUnlockErrorReviewEarly) {
        await onUnlockErrorReviewEarly(item.id);
      } else {
        const nowIso = new Date().toISOString();
        await onUpdateErrorItem(item.id, { unlock_review_at: nowIso });
        onNotify?.('Đã mở khóa sớm câu yếu để học sinh làm lại ngay.', 'success');
      }
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể mở khóa sớm câu yếu.',
        'error'
      );
    } finally {
      setUnlockBusyId(null);
    }
  };

  return { activeTagMasteries, unseenQuestionsByTag, handleBuildUnseenSkillDrill, handleUnlockEarly };
}
