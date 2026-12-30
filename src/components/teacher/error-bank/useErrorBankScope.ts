import React, { useEffect, useMemo } from 'react';
import { AssignmentRecord, AssignmentTrack, ClassMemberRecord, ErrorBankRecord, ErrorStatus, ErrorTag, QuestionRecord, StudentRecord, StudentTrackId, ToeicPart, isTestStudentAccount } from '../../../types';
import { type ErrorInterventionFilterBucket } from '../../../utils/errorInterventionStore';
import { type ErrorBankMode } from './errorBankTabTypes';

interface Options {
  students: StudentRecord[];
  assignments: AssignmentRecord[];
  questions: QuestionRecord[];
  selectedClassId: string;
  classMembers: ClassMemberRecord[];
  showDemoStudents: boolean;
  selectedTrack: "all" | AssignmentTrack;
  errorBank: ErrorBankRecord[];
  initialStudentId: string | null;
  setShowDemoStudents: React.Dispatch<React.SetStateAction<boolean>>;
  setViewMode: React.Dispatch<React.SetStateAction<ErrorBankMode>>;
  setSelectedStudentId: React.Dispatch<React.SetStateAction<string>>;
  initialFocusQuestionIds: string[] | null;
  setIndividualSubView: React.Dispatch<React.SetStateAction<"questions" | "skills" | "history">>;
  setRedoFilter: React.Dispatch<React.SetStateAction<"all" | ErrorInterventionFilterBucket>>;
  setBlankOnly: React.Dispatch<React.SetStateAction<boolean>>;
  setTaughtFilter: React.Dispatch<React.SetStateAction<"all" | "untaught" | "taught">>;
  setVerifyFilter: React.Dispatch<React.SetStateAction<"all" | "pending_review" | "low_confidence" | "verified">>;
  setPartFilter: React.Dispatch<React.SetStateAction<"all" | ToeicPart>>;
  setTagFilter: React.Dispatch<React.SetStateAction<ErrorTag | "all">>;
  setStatusFilter: React.Dispatch<React.SetStateAction<ErrorStatus | "all" | "untagged">>;
  setSearch: React.Dispatch<React.SetStateAction<string>>;
  setActiveRedoTaskFilterId: React.Dispatch<React.SetStateAction<string | null>>;
  selectedStudentId: string;
  removedByRegradeIds: Record<string, boolean>;
}

export function useErrorBankScope({ students, assignments, questions, selectedClassId, classMembers, showDemoStudents, selectedTrack,
  errorBank, initialStudentId, setShowDemoStudents, setViewMode, setSelectedStudentId,
  initialFocusQuestionIds, setIndividualSubView, setRedoFilter, setBlankOnly, setTaughtFilter,
  setVerifyFilter, setPartFilter, setTagFilter, setStatusFilter, setSearch,
  setActiveRedoTaskFilterId, selectedStudentId, removedByRegradeIds }: Options) {
  const hasDemoStudents = useMemo(
    () => students.some((s) => isTestStudentAccount(s)),
    [students]
  );

  // Lookup map: question_id -> assignment track
  const questionTrackMap = useMemo(() => {
    const assignTrack = new Map<string, AssignmentTrack>();
    for (const a of assignments) {
      assignTrack.set(a.id, a.track ?? 'toeic');
    }
    const qTrack = new Map<string, AssignmentTrack>();
    for (const q of questions) {
      const t = assignTrack.get(q.assignment_id);
      if (t) qTrack.set(q.id, t);
    }
    return qTrack;
  }, [assignments, questions]);

  // Scoped students matching Topbar class + track + demo filter
  const scopedStudents = useMemo(() => {
    const classSet =
      selectedClassId !== 'all'
        ? new Set(
            classMembers
              .filter((m) => m.class_id === selectedClassId)
              .map((m) => m.student_id)
          )
        : null;

    return students.filter((s) => {
      if (!showDemoStudents && isTestStudentAccount(s)) return false;
      if (classSet && !classSet.has(s.id)) return false;
      if (
        selectedTrack !== 'all' &&
        selectedTrack !== 'speed_reading' &&
        !(s.active_tracks ?? ['toeic']).includes(selectedTrack as StudentTrackId)
      ) {
        return false;
      }
      return true;
    });
  }, [students, classMembers, selectedClassId, selectedTrack, showDemoStudents]);

  const scopedStudentMap = useMemo(
    () => new Map(scopedStudents.map((s) => [s.id, s])),
    [scopedStudents]
  );

  // Scoped error bank strictly isolated to students & track in current Topbar selection
  const scopedErrorBank = useMemo(() => {
    return errorBank.filter((eb) => {
      const stu = scopedStudentMap.get(eb.student_id);
      if (!stu) return false;
      if (selectedTrack !== 'all' && selectedTrack !== 'speed_reading') {
        const resolvedTrack =
          eb.track ??
          (eb.question_id ? questionTrackMap.get(eb.question_id) : undefined);
        if (resolvedTrack && resolvedTrack !== selectedTrack) {
          return false;
        }
      }
      return true;
    });
  }, [errorBank, scopedStudentMap, selectedTrack, questionTrackMap]);

  // Count active (unmastered) errors per student in scope
  const studentCountsMap = useMemo(() => {
    const counts = new Map<string, { active: number; total: number }>();
    for (const stu of scopedStudents) {
      counts.set(stu.id, { active: 0, total: 0 });
    }
    for (const eb of scopedErrorBank) {
      const cur = counts.get(eb.student_id);
      if (!cur) continue;
      cur.total += 1;
      if (eb.status !== 'mastered') cur.active += 1;
    }
    return counts;
  }, [scopedStudents, scopedErrorBank]);

  const sortedScopedStudents = useMemo(() => {
    return scopedStudents.toSorted((a, b) => {
      const ca = studentCountsMap.get(a.id)?.active ?? 0;
      const cb = studentCountsMap.get(b.id)?.active ?? 0;
      if (cb !== ca) return cb - ca;
      return a.name.localeCompare(b.name, 'vi');
    });
  }, [scopedStudents, studentCountsMap]);

  // Sync initialStudentId & initialFocusQuestionIds jump from SubmissionReportView / Inbox
  useEffect(() => {
    if (!initialStudentId) return;
    const stu = students.find((s) => s.id === initialStudentId);
    if (isTestStudentAccount(stu)) {
      setShowDemoStudents(true);
    }
    setViewMode('individual');
    setSelectedStudentId(initialStudentId);
    if (initialFocusQuestionIds && initialFocusQuestionIds.length > 0) {
      setIndividualSubView('questions');
      setRedoFilter('all');
      setBlankOnly(false);
      setTaughtFilter('all');
      setVerifyFilter('all');
      setPartFilter('all');
      setTagFilter('all');
      setStatusFilter('all');
      setSearch('');
      setActiveRedoTaskFilterId(null);
    }
  }, [initialStudentId, initialFocusQuestionIds, students]);

  // Ensure selectedStudentId always stays inside scopedStudents (default to first student with active errors)
  useEffect(() => {
    if (sortedScopedStudents.length === 0) {
      if (selectedStudentId) setSelectedStudentId('');
      return;
    }
    if (!selectedStudentId || !scopedStudentMap.has(selectedStudentId)) {
      if (initialStudentId && scopedStudentMap.has(initialStudentId)) {
        setSelectedStudentId(initialStudentId);
      } else {
        setSelectedStudentId(sortedScopedStudents[0].id);
      }
    }
  }, [sortedScopedStudents, scopedStudentMap, selectedStudentId, initialStudentId]);

  const activeStudent = scopedStudentMap.get(selectedStudentId) ?? null;

  // Errors strictly isolated to the selected student (Mode A)
  const activeStudentErrors = useMemo(() => {
    if (!activeStudent) return [];
    return scopedErrorBank.filter(
      (e) => e.student_id === activeStudent.id && !removedByRegradeIds[e.id]
    );
  }, [scopedErrorBank, activeStudent, removedByRegradeIds]);

  return { activeStudentErrors, activeStudent, scopedErrorBank, scopedStudentMap, scopedStudents,
    questionTrackMap, hasDemoStudents, sortedScopedStudents };
}
