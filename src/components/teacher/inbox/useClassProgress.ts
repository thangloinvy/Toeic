import { useEffect, useMemo, useState } from 'react';
import type { AssignmentTrack, ClassRecord, ClassroomProgressStatus, WorkspaceSnapshot } from '../../../types';
import { isTestStudentAccount } from '../../../types';
import type { TeacherInboxModuleData } from '../../../hooks/useTeacherInboxData';
import { getLocalReviewedMap } from '../../../services/modules/inboxReviewService';
import { classDistributionIndex, indexProgress, type MatrixTaskColumn } from '../../../utils/classProgressMatrix';
import { summarizeListeningRedoStats } from '../../../services/modules/listeningRedoService';
import {
  resolveExamProgressStatus,
  resolveReadingMatrixProgressStatus,
} from '../../../utils/progressStatusHelpers';
import { OPEN_ENDED_READING_TYPES } from '../../../utils/pendingGradingAuditor';
import { isManualReadingGradingMode } from '../../../types';
import { evaluateTaskForClassMatrix } from '../../../services/modules/classTrackService';

export interface ProgressSource {
  workspace: WorkspaceSnapshot;
  moduleData: TeacherInboxModuleData;
  server: boolean;
  loadingModules: boolean;
  matrixFailed: boolean;
  selectedTrack: AssignmentTrack | 'all';
}

export type OpenStudentProgress = (classId: string, studentId: string) => void;

export function useClassProgress(
  {workspace, moduleData, server, loadingModules, selectedTrack}: ProgressSource,
  matrixClass: ClassRecord | null,
  includeIndividualTasks: boolean,
  enabled: boolean,
) {
  const {
    writingTasks,
    writingSubs,
    speakingTasks,
    speakingSubs,
    speedTasks,
    speedAttempts,
    clinics,
    clinicSubs,
    listeningRedos,
    errorRedos,
  } = moduleData;
  const matrixExams = server ? moduleData.matrixExams : workspace.submissions;
  const matrixReading = server ? moduleData.matrixReading : workspace.readingSubmissions;
  const localReviewedMap = useMemo(
    () => getLocalReviewedMap(),
    [matrixExams, matrixReading, moduleData]
  );
  const matrixStudents = useMemo(() => {
    if (!matrixClass) return [];
    const memberIds = new Set(
      (workspace.classMembers ?? [])
        .filter((m) => m.class_id === matrixClass.id)
        .map((m) => m.student_id)
    );
    return workspace.students.filter(
      (s) => !isTestStudentAccount(s) && memberIds.has(s.id)
    );
  }, [matrixClass, workspace.classMembers, workspace.students]);

  const [matrixNow, setMatrixNow] = useState(Date.now);
  useEffect(() => {
    if (!enabled) return;
    setMatrixNow(Date.now());
    const timer = window.setInterval(() => setMatrixNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  const matrixBusy = loadingModules || Boolean(server && (!matrixReading || !matrixExams || !moduleData.matrixVideos));
  const allMatrixColumns = useMemo<MatrixTaskColumn[]>(() => {
    if (!matrixClass || !enabled) return [];
    const inTrack = (track?: string | null) => selectedTrack === 'all' || selectedTrack === 'speed_reading'
      || !track || track === 'general' || track === selectedTrack;
    const cols: MatrixTaskColumn[] = [];
    const nowMs = matrixNow;
    const distributions = classDistributionIndex(workspace.contentDistributions ?? [], matrixClass.id,
      matrixStudents, includeIndividualTasks, nowMs);
    const latestExam = indexProgress(matrixExams ?? [], s => s.assignment_id, s => s.submitted_at);
    const writing = indexProgress(writingSubs, s => s.task_id);
    const speaking = indexProgress(speakingSubs, s => s.task_id);
    const clinic = indexProgress(clinicSubs, s => s.clinic_id);
    const speed = indexProgress(speedAttempts, s => s.task_id, s => s.created_at);
    const reading = indexProgress(matrixReading ?? [], s => s.section_id);

    // 1. Exams (Strictly scoped: legacy open links with empty class/student are excluded)
    for (const a of workspace.assignments) {
      if ((a.status ?? 'published') !== 'published') continue;
      if (!inTrack(a.track ?? 'toeic')) continue;
      const scope = evaluateTaskForClassMatrix({
        matrixClass,
        classMembers: matrixStudents,
        task: {
          targetClassIds: a.target_class_ids,
          assignedStudentIds: a.assigned_student_ids,
          legacyStudentId: a.student_id,
          track: a.track,
        },
        includeIndividualTasks,
      });
      const recipients = distributions.get('exam:' + a.id);
      const direct = !(a.wave_only ?? Boolean(recipients)) && scope.includeInMatrix;
      if (!recipients?.size && !direct) continue;

      cols.push({
        key: `ex-${a.id}`,
        skill: 'exam',
        title: a.title,
        dueAt: a.due_at,
        createdAt: a.created_at,
        getCell: (studentId) => {
          if (!recipients?.has(studentId) && !(direct && (scope.assignedToWholeClass || scope.assignedStudentIds.has(studentId)))) {
            return { status: 'not_assigned', label: '', overdue: false };
          }
          const dueAt = recipients?.has(studentId) ? recipients.get(studentId) ?? null : a.due_at;
          const dueMs = dueAt ? Date.parse(dueAt) : NaN;
          const latest = latestExam(a.id, studentId);
          const status: ClassroomProgressStatus = resolveExamProgressStatus(
            latest,
            latest ? localReviewedMap[`exam:${latest.id}`] : null
          );
          const overdue =
            !Number.isNaN(dueMs) &&
            nowMs > dueMs &&
            (status === 'not_started' || status === 'needs_redo');
          return {
            status,
            dueAt,
            label: latest ? `${latest.score_correct}/${latest.score_total}` : '',
            overdue,
          };
        },
      });
    }

    // 2. Writing
    for (const wt of writingTasks) {
      if (wt.status !== 'published') continue;
      if (!inTrack(wt.track)) continue;
      const scope = evaluateTaskForClassMatrix({
        matrixClass,
        classMembers: matrixStudents,
        task: {
          targetClassIds: wt.target_class_ids,
          assignedStudentIds: wt.assigned_student_ids,
          track: wt.track,
        },
        includeIndividualTasks,
      });
      if (!scope.includeInMatrix) continue;

      const dueMs = wt.due_at ? new Date(wt.due_at).getTime() : NaN;
      cols.push({
        key: `wr-${wt.id}`,
        skill: 'writing',
        title: wt.title,
        dueAt: wt.due_at,
        createdAt: wt.created_at,
        getCell: (studentId) => {
          if (!scope.assignedToWholeClass && !scope.assignedStudentIds.has(studentId)) {
            return { status: 'not_assigned', label: '', overdue: false };
          }
          const sub = writing(wt.id, studentId);
          const status: ClassroomProgressStatus = sub
            ? sub.workflow_status
            : 'not_started';
          const overdue =
            !Number.isNaN(dueMs) &&
            nowMs > dueMs &&
            (status === 'not_started' || status === 'needs_redo');
          const band = sub?.criteria_scores?.overall_band;
          return {
            status,
            label: typeof band === 'number' ? `B${band.toFixed(1)}` : '',
            overdue,
          };
        },
      });
    }

    // 3. Structure Clinics
    for (const sc of clinics) {
      if (sc.status !== 'published') continue;
      if (!inTrack(sc.track)) continue;
      const scope = evaluateTaskForClassMatrix({
        matrixClass,
        classMembers: matrixStudents,
        task: {
          targetClassIds: sc.target_class_ids,
          assignedStudentIds: sc.assigned_student_ids,
          track: sc.track,
        },
        includeIndividualTasks,
      });
      if (!scope.includeInMatrix) continue;

      const dueMs = sc.due_at ? new Date(sc.due_at).getTime() : NaN;
      cols.push({
        key: `sc-${sc.id}`,
        skill: 'structure_clinic',
        title: `Cấu trúc: ${sc.target_structure}`,
        dueAt: sc.due_at,
        createdAt: sc.created_at,
        getCell: (studentId) => {
          if (!scope.assignedToWholeClass && !scope.assignedStudentIds.has(studentId)) {
            return { status: 'not_assigned', label: '', overdue: false };
          }
          const sub = clinic(sc.id, studentId);
          const status: ClassroomProgressStatus = sub
            ? sub.workflow_status
            : 'not_started';
          const overdue =
            !Number.isNaN(dueMs) &&
            nowMs > dueMs &&
            (status === 'not_started' || status === 'needs_redo');
          return {
            status,
            label: sub ? `${sub.student_sentences?.length ?? 0} câu` : '',
            overdue,
          };
        },
      });
    }

    // 4. Speaking
    for (const spk of speakingTasks) {
      if (spk.status !== 'published') continue;
      if (!inTrack(spk.track)) continue;
      const scope = evaluateTaskForClassMatrix({
        matrixClass,
        classMembers: matrixStudents,
        task: {
          targetClassIds: spk.target_class_ids,
          assignedStudentIds: spk.assigned_student_ids,
          track: spk.track,
        },
        includeIndividualTasks,
      });
      if (!scope.includeInMatrix) continue;

      const dueMs = spk.due_at ? new Date(spk.due_at).getTime() : NaN;
      cols.push({
        key: `sp-${spk.id}`,
        skill: 'speaking',
        title: spk.title,
        dueAt: spk.due_at,
        createdAt: spk.created_at,
        getCell: (studentId) => {
          if (!scope.assignedToWholeClass && !scope.assignedStudentIds.has(studentId)) {
            return { status: 'not_assigned', label: '', overdue: false };
          }
          const sub = speaking(spk.id, studentId);
          const status: ClassroomProgressStatus = sub
            ? sub.workflow_status
            : 'not_started';
          const overdue =
            !Number.isNaN(dueMs) &&
            nowMs > dueMs &&
            (status === 'not_started' || status === 'needs_redo');
          const band = sub?.rubric_scores?.overall_band;
          return {
            status,
            label: typeof band === 'number' ? `B${band.toFixed(1)}` : '',
            overdue,
          };
        },
      });
    }

    // 5. Speed Reading
    for (const sr of speedTasks) {
      if (sr.status !== 'published') continue;
      if (!inTrack(sr.track)) continue;
      const scope = evaluateTaskForClassMatrix({
        matrixClass,
        classMembers: matrixStudents,
        task: {
          targetClassIds: sr.target_class_ids,
          assignedStudentIds: sr.assigned_student_ids,
          track: sr.track,
        },
        includeIndividualTasks,
      });
      if (!scope.includeInMatrix) continue;

      const dueMs = sr.due_at ? new Date(sr.due_at).getTime() : NaN;
      cols.push({
        key: `sr-${sr.id}`,
        skill: 'speed_reading',
        title: sr.title,
        dueAt: sr.due_at,
        createdAt: sr.created_at,
        getCell: (studentId) => {
          if (!scope.assignedToWholeClass && !scope.assignedStudentIds.has(studentId)) {
            return { status: 'not_assigned', label: '', overdue: false };
          }
          const latest = speed(sr.id, studentId);
          const status: ClassroomProgressStatus = latest
            ? 'completed'
            : 'not_started';
          const overdue = !Number.isNaN(dueMs) && nowMs > dueMs && !latest;
          return {
            status,
            label: latest?.wpm_score
              ? `${latest.wpm_score}wpm`
              : latest?.pacer_max_wpm
                ? `P${latest.pacer_max_wpm}`
                : '',
            overdue,
          };
        },
      });
    }

    // 6. Extensive Reading & Worksheets (scoped via assigned_student_ids, worksheet_class_id & published waves)
    const rBooksMap = new Map(
      (workspace.readingBooks ?? []).map((b) => [b.id, b])
    );
    const manualSections = new Set((workspace.readingActivities ?? [])
      .filter(a => isManualReadingGradingMode(a.grading_mode) ||
        OPEN_ENDED_READING_TYPES.has(String(a.activity_type ?? '').toLowerCase()))
      .map(a => a.section_id));
    const rosterByBook = new Map<string, Map<string, string | null>>();
    for (const book of rBooksMap.values()) {
      if (book.status !== 'published') continue;
      const waves = distributions.get('reading:' + book.id);
      const roster = new Map(waves);
      // Legacy class worksheets use a frozen roster, not all current members.
      const legacy = book.worksheet_class_id ? book.worksheet_class_id === matrixClass.id
        : !(book.wave_only ?? Boolean(waves)) && includeIndividualTasks;
      if (legacy) {
        const direct = new Set(book.assigned_student_ids);
        for (const { id } of matrixStudents) if (direct.has(id) && !roster.has(id)) roster.set(id, null);
      }
      if (roster.size) rosterByBook.set(book.id, roster);
    }
    for (const sec of workspace.readingSections ?? []) {
      const book = rBooksMap.get(sec.book_id);
      const roster = rosterByBook.get(sec.book_id);
      if (!book || !roster || sec.is_unlocked === false) continue;
      const needsTeacher = manualSections.has(sec.id);
      cols.push({
        key: 'rd-' + sec.id,
        skill: 'reading',
        title: book.title + ' · ' + sec.title,
        createdAt: book.created_at,
        getCell: (studentId) => {
          if (!roster.has(studentId)) return { status: 'not_assigned', label: '', overdue: false };
          const dueAt = roster.get(studentId) ?? null;
          const sub = reading(sec.id, studentId);
          const status = resolveReadingMatrixProgressStatus(sub, {
            needsTeacher,
            localReviewedAt: sub?.id ? localReviewedMap[`reading:${sub.id}`] : null,
          });
          return {
            status,
            label: sub ? `${sub.auto_score ?? 0}/${sub.auto_total ?? 0}` : '',
            draft: sub?.status === 'in_progress' && !sub.submitted_at,
            dueAt,
            overdue: Boolean(dueAt && nowMs > Date.parse(dueAt) && (status === 'not_started' || status === 'needs_redo')),
          };
        },
      });
    }

    // 7. Listening 2-Step Redos
    for (const lr of listeningRedos) {
      if (!inTrack(lr.task.track)) continue;
      const scope = evaluateTaskForClassMatrix({
        matrixClass,
        classMembers: matrixStudents,
        task: {
          assignedStudentIds: [lr.task.student_id],
          track: lr.task.track,
        },
        includeIndividualTasks,
      });
      if (!scope.includeInMatrix) continue;
      const st = summarizeListeningRedoStats(lr);
      const dueMs = lr.task.due_at ? new Date(lr.task.due_at).getTime() : NaN;
      cols.push({
        key: `lr-${lr.task.id}`,
        skill: 'listening_redo',
        title: lr.task.title,
        dueAt: lr.task.due_at,
        createdAt: lr.task.created_at,
        getCell: (studentId) => {
          if (studentId !== lr.task.student_id) {
            return { status: 'not_assigned', label: '', overdue: false };
          }
          const status: ClassroomProgressStatus =
            lr.task.workflow_status === 'completed' ? 'completed' : 'needs_redo';
          const overdue =
            !Number.isNaN(dueMs) && nowMs > dueMs && status !== 'completed';
          return {
            status,
            label: `${st.completedCount}/${st.totalCount}`,
            overdue,
          };
        },
      });
    }

    if (includeIndividualTasks) {
      const members = new Set(matrixStudents.map(s => s.id));
      for (const task of errorRedos) {
        if (!inTrack(task.track) || !members.has(task.student_id)) continue;
        const done = task.workflow_status === 'completed';
        cols.push({
          key: 'redo-' + task.id, skill: 'error_redo', title: task.title,
          createdAt: task.created_at, dueAt: task.due_at,
          getCell: id => ({
            status: id !== task.student_id ? 'not_assigned' : done ? 'completed' : 'needs_redo',
            label: done ? task.score_correct + '/' + task.score_total : '',
            overdue: Boolean(!done && task.due_at && nowMs > Date.parse(task.due_at)),
          }),
        });
      }
    }
    for (const video of moduleData.matrixVideos ?? []) {
      if (video.class_id !== matrixClass.id) continue;
      cols.push({
        key: 'video-' + video.id, skill: 'video_worksheet', title: video.title, createdAt: video.created_at,
        getCell: id => ({
          status: !Object.hasOwn(video.progress, id) ? 'not_started'
            : video.progress[id] ? 'completed' : 'submitted_pending',
          label: '', overdue: false,
        }),
      });
    }
    return cols.sort((a, b) => {
      const ta = new Date(a.dueAt || a.createdAt || 0).getTime();
      const tb = new Date(b.dueAt || b.createdAt || 0).getTime();
      return tb - ta;
    });
  }, [
    enabled,
    selectedTrack,
    matrixClass,
    matrixStudents,
    includeIndividualTasks,
    workspace.assignments,
    matrixExams,
    matrixNow,
    moduleData.matrixVideos,
    workspace.readingBooks,
    workspace.readingSections,
    workspace.readingActivities,
    workspace.contentDistributions,
    matrixReading,
    localReviewedMap,
    writingTasks,
    writingSubs,
    speakingTasks,
    speakingSubs,
    speedTasks,
    speedAttempts,
    clinics,
    clinicSubs,
    listeningRedos,
    errorRedos,
  ]);

  return {matrixStudents, matrixBusy, matrixNow, allMatrixColumns};
}
