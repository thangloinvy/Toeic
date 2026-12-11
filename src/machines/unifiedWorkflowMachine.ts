import { createMachine, type TaggedEvent, type TaggedState } from './core';
import type { SubmissionStatus } from '../types';
import type { ReadingSubmissionGradingStatus, ReadingSubmissionStatus } from '../types/reading';
import type { SpeakingWorkflowStatus } from '../types/speaking';
import type { WritingWorkflowStatus } from '../types/writing';
import type { ClinicSubmissionWorkflowStatus } from '../types/structureClinic';
import type { ListeningRedoWorkflowStatus } from '../types/listeningRedo';
import type { ErrorRedoWorkflowStatus } from '../types/errorRedo';

export type UnifiedWorkflowStatus =
  | 'not_started'
  | 'in_progress'
  | 'awaiting_teacher'
  | 'needs_student_action'
  | 'completed';

export type UnifiedWorkflowActor = 'student' | 'teacher' | 'none';

export type UnifiedWorkflowModuleKind =
  | 'exam'
  | 'reading'
  | 'writing'
  | 'speaking'
  | 'structure_clinic'
  | 'listening_redo'
  | 'error_redo';

export type NormalizeWorkflowInput =
  | {
      readonly module: 'exam';
      readonly submissionStatus?: SubmissionStatus | null;
    }
  | {
      readonly module: 'reading';
      readonly submissionStatus?: ReadingSubmissionStatus | null;
      readonly gradingStatus?: ReadingSubmissionGradingStatus | string | null;
      readonly redoPendingByTeacher?: boolean;
      readonly redoResubmitted?: boolean;
    }
  | {
      readonly module: 'writing';
      readonly workflowStatus?: WritingWorkflowStatus | null;
    }
  | {
      readonly module: 'speaking';
      readonly workflowStatus?: SpeakingWorkflowStatus | null;
    }
  | {
      readonly module: 'structure_clinic';
      readonly workflowStatus?: ClinicSubmissionWorkflowStatus | null;
    }
  | {
      readonly module: 'listening_redo';
      readonly workflowStatus?: ListeningRedoWorkflowStatus | null;
    }
  | {
      readonly module: 'error_redo';
      readonly workflowStatus?: ErrorRedoWorkflowStatus | null;
    };

export interface NormalizedWorkflowVerdict {
  readonly status: UnifiedWorkflowStatus;
  readonly actor: UnifiedWorkflowActor;
  readonly labelVi: string;
  readonly needsTeacherAction: boolean;
  readonly needsStudentAction: boolean;
}

/**
 * Unifies 7 divergent status enums across Exam, Reading, Writing, Speaking,
 * Structure Clinic, Listening Redo, and Targeted Error Redo into one canonical
 * answer to: "Who acts next — Student, Teacher, or Done?".
 */
export function normalizeModuleWorkflowState(
  input: NormalizeWorkflowInput
): NormalizedWorkflowVerdict {
  switch (input.module) {
    case 'exam': {
      if (!input.submissionStatus) {
        return {
          status: 'not_started',
          actor: 'student',
          labelVi: 'Chưa làm bài',
          needsTeacherAction: false,
          needsStudentAction: true,
        };
      }
      if (input.submissionStatus === 'needs_redo') {
        return {
          status: 'needs_student_action',
          actor: 'student',
          labelVi: 'Cần sửa lại',
          needsTeacherAction: false,
          needsStudentAction: true,
        };
      }
      if (input.submissionStatus === 'reviewed') {
        return {
          status: 'completed',
          actor: 'none',
          labelVi: 'GV đã chấm',
          needsTeacherAction: false,
          needsStudentAction: false,
        };
      }
      return {
        status: 'awaiting_teacher',
        actor: 'teacher',
        labelVi: 'Chờ GV duyệt',
        needsTeacherAction: true,
        needsStudentAction: false,
      };
    }

    case 'reading': {
      if (!input.submissionStatus) {
        return {
          status: 'not_started',
          actor: 'student',
          labelVi: 'Chưa đọc',
          needsTeacherAction: false,
          needsStudentAction: true,
        };
      }
      if (input.redoPendingByTeacher) {
        return {
          status: 'needs_student_action',
          actor: 'student',
          labelVi: 'GV nhắc sửa lại',
          needsTeacherAction: false,
          needsStudentAction: true,
        };
      }
      if (input.redoResubmitted) {
        return {
          status: 'awaiting_teacher',
          actor: 'teacher',
          labelVi: 'HS đã sửa · Chờ duyệt',
          needsTeacherAction: true,
          needsStudentAction: false,
        };
      }
      if (input.submissionStatus === 'in_progress') {
        return {
          status: 'in_progress',
          actor: 'student',
          labelVi: 'Đang làm dở',
          needsTeacherAction: false,
          needsStudentAction: true,
        };
      }
      if (
        input.submissionStatus === 'reviewed' ||
        input.gradingStatus === 'teacher_graded' ||
        input.gradingStatus === 'auto_graded'
      ) {
        return {
          status: 'completed',
          actor: 'none',
          labelVi:
            input.submissionStatus === 'reviewed' ||
            input.gradingStatus === 'teacher_graded'
              ? 'GV đã chấm'
              : 'Đã hoàn thành',
          needsTeacherAction: false,
          needsStudentAction: false,
        };
      }
      return {
        status: 'awaiting_teacher',
        actor: 'teacher',
        labelVi: 'Chờ GV chấm tự luận',
        needsTeacherAction: true,
        needsStudentAction: false,
      };
    }

    case 'writing':
    case 'speaking':
    case 'structure_clinic': {
      const wf = input.workflowStatus;
      if (!wf || wf === 'not_started') {
        return {
          status: 'not_started',
          actor: 'student',
          labelVi: 'Chưa làm',
          needsTeacherAction: false,
          needsStudentAction: true,
        };
      }
      if (wf === 'needs_redo') {
        return {
          status: 'needs_student_action',
          actor: 'student',
          labelVi: 'Cần sửa lại',
          needsTeacherAction: false,
          needsStudentAction: true,
        };
      }
      if (wf === 'submitted_pending') {
        return {
          status: 'awaiting_teacher',
          actor: 'teacher',
          labelVi: 'Đã nộp · Chờ GV chấm',
          needsTeacherAction: true,
          needsStudentAction: false,
        };
      }
      return {
        status: 'completed',
        actor: 'none',
        labelVi: 'Hoàn thành',
        needsTeacherAction: false,
        needsStudentAction: false,
      };
    }

    case 'listening_redo':
    case 'error_redo': {
      const wf = input.workflowStatus ?? 'assigned';
      if (wf === 'completed') {
        return {
          status: 'completed',
          actor: 'none',
          labelVi: 'Đã hoàn thành',
          needsTeacherAction: false,
          needsStudentAction: false,
        };
      }
      if (wf === 'in_progress') {
        return {
          status: 'in_progress',
          actor: 'student',
          labelVi: 'Đang sửa lỗi',
          needsTeacherAction: false,
          needsStudentAction: true,
        };
      }
      return {
        status: 'not_started',
        actor: 'student',
        labelVi: 'Chưa làm',
        needsTeacherAction: false,
        needsStudentAction: true,
      };
    }
  }
}

interface UnifiedWorkflowMachineState extends TaggedState<UnifiedWorkflowStatus> {}
type UnifiedWorkflowMachineEvent = TaggedEvent<
  'STUDENT_START' | 'STUDENT_SUBMIT' | 'TEACHER_REQUEST_REDO' | 'TEACHER_COMPLETE' | 'AUTO_COMPLETE'
>;

export const unifiedWorkflowMachine = createMachine<
  UnifiedWorkflowMachineState,
  UnifiedWorkflowMachineEvent
>({
  id: 'unified-pedagogical-workflow',
  title: 'Cross-Module Student ↔ Teacher Closed-Loop Workflow',
  domain: 'pedagogy',
  files: [
    'src/machines/unifiedWorkflowMachine.ts',
    'src/utils/studentUnifiedTasks.ts',
    'src/utils/inboxClassifier.ts',
    'src/utils/pendingGradingAuditor.ts',
    'src/types/classTrack.ts',
  ],
  invariants: [
    'Every student assignment across all 7 modules resolves cleanly to one next actor: `student`, `teacher`, or `none`.',
    'Notification badges & inbox counters MUST only trigger when `needsTeacherAction === true` (teacher inbox) or `needsStudentAction === true` (student todo).',
    'Bidirectional feedback loop (`awaiting_teacher <-> needs_student_action`) terminates cleanly at `completed`.',
  ],
  initialState: { status: 'not_started' },
  states: {
    not_started: {
      label: 'Chưa làm',
      description: 'Bài đã giao cho học sinh, chưa có dữ liệu tương tác.',
      allowedNext: ['in_progress', 'awaiting_teacher', 'completed'],
    },
    in_progress: {
      label: 'Đang làm dở',
      description: 'Học sinh có bản nháp / tiến độ từng bước chưa nộp.',
      allowedNext: ['awaiting_teacher', 'completed'],
    },
    awaiting_teacher: {
      label: 'Chờ giáo viên chấm / duyệt',
      description: 'Xuất hiện trong UnifiedGradingInbox & TeacherPendingGradingBell.',
      allowedNext: ['needs_student_action', 'completed'],
    },
    needs_student_action: {
      label: 'Cần học sinh sửa lại',
      description: 'Giáo viên đã chấm và yêu cầu redo/rewrite; đẩy sang StudentHub mục Cần làm ngay.',
      allowedNext: ['awaiting_teacher', 'completed'],
    },
    completed: {
      label: 'Đã hoàn thành & đóng vòng',
      description: 'Không còn tác vụ chờ từ cả hai phía (ngoại trừ ôn tập tự giác).',
      allowedNext: ['needs_student_action'],
    },
  },
  transition(_state, event) {
    switch (event.type) {
      case 'STUDENT_START':
        return { status: 'in_progress' };
      case 'STUDENT_SUBMIT':
        return { status: 'awaiting_teacher' };
      case 'TEACHER_REQUEST_REDO':
        return { status: 'needs_student_action' };
      case 'TEACHER_COMPLETE':
      case 'AUTO_COMPLETE':
        return { status: 'completed' };
    }
  },
});
