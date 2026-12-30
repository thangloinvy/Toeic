import { countReviewItems } from './reviewCounts';
import React, { useEffect, useMemo, useState } from 'react';
import { normalizeLegacyTag } from '../../../constants/errorTaxonomy';
import { AssignmentRecord, AssignmentTrack, ErrorBankRecord, ErrorRedoTaskRecord, ErrorStatus, ErrorTag, ListeningRedoWithSubmission, StudentRecord, ToeicPart } from '../../../types';
import { getErrorInterventionStatus, type ErrorInterventionFilterBucket, type ErrorInterventionMap, type ErrorInterventionStatusResult } from '../../../utils/errorInterventionStore';
import { getErrorTaughtState, type ErrorTaughtMap } from '../../../utils/errorTaughtStore';
import { eConfidence } from './errorBankTabTypes';

interface Options {
  initialFocusQuestionIds: string[] | null;
  activeStudentErrors: ErrorBankRecord[];
  interventionsMap: ErrorInterventionMap;
  assignments: AssignmentRecord[];
  effectiveListeningRedos: ListeningRedoWithSubmission[];
  effectiveErrorRedos: ErrorRedoTaskRecord[];
  activeStudent: StudentRecord | null;
  activeRedoTaskFilterId: string | null;
  search: string;
  partFilter: "all" | ToeicPart;
  statusFilter: ErrorStatus | "all" | "untagged";
  verifyFilter: "all" | "pending_review" | "low_confidence" | "verified";
  taughtFilter: "all" | "untaught" | "taught";
  taughtMap: ErrorTaughtMap;
  blankOnly: boolean;
  tagFilter: ErrorTag | "all";
  redoFilter: "all" | ErrorInterventionFilterBucket;
  setSearch: React.Dispatch<React.SetStateAction<string>>;
  setPartFilter: React.Dispatch<React.SetStateAction<"all" | ToeicPart>>;
  setStatusFilter: React.Dispatch<React.SetStateAction<ErrorStatus | "all" | "untagged">>;
  setTagFilter: React.Dispatch<React.SetStateAction<ErrorTag | "all">>;
  setRedoFilter: React.Dispatch<React.SetStateAction<"all" | ErrorInterventionFilterBucket>>;
  setTaughtFilter: React.Dispatch<React.SetStateAction<"all" | "untaught" | "taught">>;
  setVerifyFilter: React.Dispatch<React.SetStateAction<"all" | "pending_review" | "low_confidence" | "verified">>;
  setBlankOnly: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveRedoTaskFilterId: React.Dispatch<React.SetStateAction<string | null>>;
  setAdvancedFiltersOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setIndividualSubView: React.Dispatch<React.SetStateAction<"questions" | "skills" | "history">>;
  selectedStudentId: string;
  selectedClassId: string;
  selectedTrack: "all" | AssignmentTrack;
  setJustAssignedIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
}

export function useErrorBankFilters({ initialFocusQuestionIds, activeStudentErrors, interventionsMap, assignments,
  effectiveListeningRedos, effectiveErrorRedos, activeStudent, activeRedoTaskFilterId, search,
  partFilter, statusFilter, verifyFilter, taughtFilter, taughtMap, blankOnly, tagFilter, redoFilter,
  setSearch, setPartFilter, setStatusFilter, setTagFilter, setRedoFilter, setTaughtFilter,
  setVerifyFilter, setBlankOnly, setActiveRedoTaskFilterId, setAdvancedFiltersOpen, setSelectedIds,
  setIndividualSubView, selectedStudentId, selectedClassId, selectedTrack, setJustAssignedIds }: Options) {
  const activeFocusQuestionIdSet = useMemo(
    () =>
      initialFocusQuestionIds && initialFocusQuestionIds.length > 0
        ? new Set(initialFocusQuestionIds)
        : null,
    [initialFocusQuestionIds]
  );

  const { pendingReviewCount, lowConfidenceCount, highConfidenceUnverifiedIds, untaggedCount } =
    useMemo(() => countReviewItems(activeStudentErrors), [activeStudentErrors]);

  const interventionByErrorId = useMemo(() => {
    const map = new Map<string, ErrorInterventionStatusResult>();
    for (const item of activeStudentErrors) {
      map.set(
        item.id,
        getErrorInterventionStatus(
          item,
          interventionsMap,
          assignments,
          effectiveListeningRedos,
          effectiveErrorRedos
        )
      );
    }
    return map;
  }, [
    activeStudentErrors,
    interventionsMap,
    assignments,
    effectiveListeningRedos,
    effectiveErrorRedos,
  ]);

  const studentRedoStats = useMemo(() => {
    let unassigned = 0;
    let pending = 0;
    let completed = 0;
    for (const item of activeStudentErrors) {
      if (item.status === 'mastered') continue;
      const bucket = interventionByErrorId.get(item.id)?.filterBucket ?? 'unassigned';
      if (bucket === 'pending') pending += 1;
      else if (bucket === 'completed') completed += 1;
      else unassigned += 1;
    }
    return {
      total: unassigned + pending + completed,
      unassigned,
      pending,
      completed,
    };
  }, [activeStudentErrors, interventionByErrorId]);

  const trackedRedoTasksForStudent = useMemo(() => {
    if (!activeStudent) return [];
    const targeted = effectiveErrorRedos
      .filter((t) => t.student_id === activeStudent.id)
      .map((t) => ({
        id: t.id,
        kind: 'targeted_redo' as const,
        kindLabel: 'Chọn lọc',
        title: t.title,
        workflowStatus: t.workflow_status,
        createdAt: t.created_at,
        dueAt: t.due_at ?? null,
        completedAt: t.completed_at ?? null,
        itemCount: t.items.length,
        scoreText:
          t.workflow_status === 'completed'
            ? `${t.score_correct}/${t.score_total || t.items.length}`
            : null,
        isOverdue:
          t.workflow_status !== 'completed' &&
          Boolean(t.due_at) &&
          Number.isFinite(Date.parse(t.due_at!)) &&
          Date.parse(t.due_at!) < Date.now(),
        errorBankIds: new Set(t.items.map((it) => it.error_bank_id).filter(Boolean)),
        questionIds: new Set(
          t.items.map((it) => it.question_id).filter((q): q is string => Boolean(q))
        ),
      }));
    const listening = effectiveListeningRedos
      .filter((lr) => lr.task.student_id === activeStudent.id)
      .map((lr) => ({
        id: lr.task.id,
        kind: 'listening_redo' as const,
        kindLabel: 'Nghe 2 bước',
        title: lr.task.title,
        workflowStatus: lr.task.workflow_status,
        createdAt: lr.task.created_at,
        dueAt: lr.task.due_at ?? null,
        completedAt: lr.task.completed_at ?? lr.submission?.submitted_at ?? lr.submission?.updated_at ?? null,
        itemCount: lr.task.items.length,
        scoreText: null as string | null,
        isOverdue:
          lr.task.workflow_status !== 'completed' &&
          Boolean(lr.task.due_at) &&
          Number.isFinite(Date.parse(lr.task.due_at!)) &&
          Date.parse(lr.task.due_at!) < Date.now(),
        errorBankIds: new Set<string>(),
        questionIds: new Set(
          lr.task.items.map((it) => it.question_id).filter((q): q is string => Boolean(q))
        ),
      }));
    return [...targeted, ...listening].sort((a, b) => {
      const aDone = a.workflowStatus === 'completed' ? 1 : 0;
      const bDone = b.workflowStatus === 'completed' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [activeStudent, effectiveErrorRedos, effectiveListeningRedos]);

  const activeRedoTaskFilter = useMemo(
    () =>
      activeRedoTaskFilterId
        ? trackedRedoTasksForStudent.find((t) => t.id === activeRedoTaskFilterId) ?? null
        : null,
    [activeRedoTaskFilterId, trackedRedoTasksForStudent]
  );

  const matchingQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const bucketRank: Record<ErrorInterventionFilterBucket, number> = {
      unassigned: 0,
      pending: 1,
      completed: 2,
    };
    return activeStudentErrors
      .filter((item) => {
        if (
          activeFocusQuestionIdSet &&
          (!item.question_id || !activeFocusQuestionIdSet.has(item.question_id))
        ) {
          return false;
        }
        if (activeRedoTaskFilter) {
          const hitEb = activeRedoTaskFilter.errorBankIds.has(item.id);
          const hitQ =
            Boolean(item.question_id) && activeRedoTaskFilter.questionIds.has(item.question_id!);
          if (!hitEb && !hitQ) return false;
        }
        if (partFilter !== 'all' && item.part !== partFilter) return false;
        if (statusFilter === 'all' && item.status === 'mastered') return false;
        if (statusFilter === 'untagged' &&
          (item.status === 'mastered' || item.primary_tag || item.error_tags.length > 0)) return false;
        if (
          statusFilter !== 'all' &&
          statusFilter !== 'untagged' &&
          item.status !== statusFilter
        ) {
          return false;
        }
        if (verifyFilter === 'pending_review' && item.tag_verified) return false;
        if (
          verifyFilter === 'low_confidence' &&
          (item.tag_verified ||
            ((item.error_tags ?? []).length > 0 &&
              Number(eConfidence(item)) >= 0.65))
        ) {
          return false;
        }
        if (verifyFilter === 'verified' && !item.tag_verified) return false;
        if (taughtFilter !== 'all') {
          const isTaught = getErrorTaughtState(item, taughtMap).taught;
          if (taughtFilter === 'taught' && !isTaught) return false;
          if (taughtFilter === 'untaught' && isTaught) return false;
        }
        if (blankOnly && Boolean((item.last_selected_option ?? item.selected_option ?? '').toString().trim())) {
          return false;
        }

        if (tagFilter !== 'all') {
          const hasTag = [item.primary_tag, ...(item.error_tags ?? [])].some(
            (t) => t && normalizeLegacyTag(t, item.part) === tagFilter
          );
          if (!hasTag) return false;
        }
        if (q) {
          const hay = `${item.source_label} ${item.question_text} ${item.teacher_note} ${item.auto_tag_reason ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ra = bucketRank[interventionByErrorId.get(a.id)?.filterBucket ?? 'unassigned'];
        const rb = bucketRank[interventionByErrorId.get(b.id)?.filterBucket ?? 'unassigned'];
        if (ra !== rb) return ra - rb;
        if (verifyFilter === 'pending_review' || verifyFilter === 'low_confidence') {
          return Number(a.auto_confidence ?? 0) - Number(b.auto_confidence ?? 0);
        }
        return (b.updated_at || b.created_at).localeCompare(
          a.updated_at || a.created_at
        );
      });
  }, [
    activeStudentErrors,
    activeFocusQuestionIdSet,
    activeRedoTaskFilter,
    interventionByErrorId,
    search,
    partFilter,
    statusFilter,
    verifyFilter,
    taughtFilter,
    blankOnly,
    taughtMap,
    tagFilter,
  ]);

  const { filtered, matchingRedoStats } = useMemo(() => {
    const counts = { total: matchingQuestions.length, unassigned: 0, pending: 0, completed: 0 };
    const visible = matchingQuestions.filter((item) => {
      const bucket = interventionByErrorId.get(item.id)?.filterBucket ?? 'unassigned';
      counts[bucket] += 1;
      return redoFilter === 'all' || redoFilter === bucket;
    });
    return { filtered: visible, matchingRedoStats: counts };
  }, [matchingQuestions, interventionByErrorId, redoFilter]);

  const ERROR_PAGE_SIZE = 20;
  const [errorPage, setErrorPage] = useState(1);
  const [previewErrorId, setPreviewErrorId] = useState<string | null>(null);
  const totalErrorPages = Math.max(
    1,
    Math.ceil(filtered.length / ERROR_PAGE_SIZE)
  );
  const safeErrorPage = Math.min(errorPage, totalErrorPages);
  const pagedErrors = useMemo(
    () =>
      filtered.slice(
        (safeErrorPage - 1) * ERROR_PAGE_SIZE,
        safeErrorPage * ERROR_PAGE_SIZE
      ),
    [filtered, safeErrorPage]
  );

  const previewError = pagedErrors.find(item => item.id === previewErrorId) ?? pagedErrors[0];
  const hasQuestionFilters = Boolean(
    search.trim() ||
      partFilter !== 'all' ||
      statusFilter !== 'all' ||
      tagFilter !== 'all' ||
      redoFilter !== 'all' ||
      taughtFilter !== 'all' ||
      verifyFilter !== 'all' ||
      blankOnly ||
      activeRedoTaskFilterId
  );

  const clearQuestionFilters = () => {
    setSearch('');
    setPartFilter('all');
    setStatusFilter('all');
    setTagFilter('all');
    setRedoFilter('all');
    setTaughtFilter('all');
    setVerifyFilter('all');
    setBlankOnly(false);
    setActiveRedoTaskFilterId(null);
    setAdvancedFiltersOpen(false);
    setSelectedIds({});
    setErrorPage(1);
  };

  const openQuestionView = (filters: {
    part?: ToeicPart | 'all';
    tag?: ErrorTag | null;
  } = {}) => {
    clearQuestionFilters();
    setPartFilter(filters.part ?? 'all');
    if (filters.tag === null) setStatusFilter('untagged');
    else setTagFilter(filters.tag ?? 'all');
    setIndividualSubView('questions');
  };

  useEffect(() => {
    setErrorPage(1);
    setSelectedIds({});
  }, [selectedStudentId, selectedClassId, selectedTrack, search, partFilter, statusFilter, verifyFilter, taughtFilter, redoFilter, blankOnly, activeRedoTaskFilterId, tagFilter]);

  useEffect(() => {
    setActiveRedoTaskFilterId(null);
    setJustAssignedIds({});
  }, [selectedStudentId]);

  return { pagedErrors, filtered, highConfidenceUnverifiedIds, trackedRedoTasksForStudent, studentRedoStats,
    clearQuestionFilters, hasQuestionFilters, openQuestionView, interventionByErrorId,
    matchingRedoStats, activeRedoTaskFilter, pendingReviewCount, lowConfidenceCount, untaggedCount,
    activeFocusQuestionIdSet, setPreviewErrorId, previewError, totalErrorPages, safeErrorPage,
    setErrorPage };
}
