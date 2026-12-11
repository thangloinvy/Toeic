import { createMachine, type TaggedEvent, type TaggedState } from './core';

export type ExamPreReadStatus = 'inactive' | 'running' | 'expired' | 'revealed';

export interface ExamPreReadState extends TaggedState<ExamPreReadStatus> {
  readonly durationSeconds: number;
  readonly remainingSeconds: number | null;
}

export type ExamPreReadEvent =
  | { readonly type: 'CONFIGURE_DURATION'; readonly durationSeconds: number }
  | { readonly type: 'START'; readonly durationSeconds?: number }
  | { readonly type: 'TICK' }
  | { readonly type: 'REVEAL' }
  | { readonly type: 'DISABLE' };

/**
 * Atomic Timed Pre-Read Hide sub-machine inside CBT Exam Portal (`inactive -> running -> expired -> revealed`).
 * Eliminates nested `setPreReadRunning(false)` inside `setPreReadRemaining` updater callbacks.
 */
export const examPreReadMachine = createMachine<ExamPreReadState, ExamPreReadEvent>({
  id: 'exam-pre-read',
  title: 'CBT Listening Pre-Read Timed Question Hiding',
  domain: 'exam',
  files: [
    'src/machines/examLifecycleMachine.ts',
    'src/components/student/StudentExamPortal.tsx',
  ],
  invariants: [
    'When `preReadRemaining` reaches 0 without manual reveal (`status === expired`), question stems hide to train listening.',
    'Manual reveal moves atomically from `expired` or `running` to `revealed` only when teacher allows student toggle.',
  ],
  initialState: {
    status: 'inactive',
    durationSeconds: 12,
    remainingSeconds: null,
  },
  states: {
    inactive: {
      label: 'Tắt đếm ngược đọc trước',
      description: 'Không bật tính năng che câu hỏi hoặc vừa khôi phục draft.',
      allowedNext: ['running', 'revealed'],
    },
    running: {
      label: 'Đang đếm ngược đọc câu hỏi',
      description: 'Học sinh đang đọc nhanh câu hỏi trước khi băng phát/hết giờ.',
      allowedNext: ['expired', 'revealed', 'inactive'],
    },
    expired: {
      label: 'Hết giờ đọc trước (Đang ẩn chữ)',
      description: 'Chữ câu hỏi bị che để rèn phản xạ nghe thực thụ.',
      allowedNext: ['revealed', 'running', 'inactive'],
    },
    revealed: {
      label: 'Đã mở lại chữ câu hỏi',
      description: 'Học sinh chủ động bấm Hiện chữ câu hỏi sau khi hết giờ.',
      allowedNext: ['running', 'inactive'],
    },
  },
  transition(state, event) {
    switch (event.type) {
      case 'CONFIGURE_DURATION': {
        const cleanDur = Math.max(1, Math.round(Number(event.durationSeconds) || 12));
        return {
          ...state,
          durationSeconds: cleanDur,
        };
      }
      case 'START': {
        const dur =
          event.durationSeconds !== undefined
            ? Math.max(0, Math.round(Number(event.durationSeconds) || 0))
            : state.durationSeconds;
        if (dur <= 0) {
          return {
            ...state,
            status: 'inactive',
            remainingSeconds: null,
          };
        }
        return {
          status: 'running',
          durationSeconds: dur,
          remainingSeconds: dur,
        };
      }
      case 'TICK': {
        if (state.status !== 'running' || state.remainingSeconds === null) {
          return state;
        }
        if (state.remainingSeconds <= 1) {
          return {
            ...state,
            status: 'expired',
            remainingSeconds: 0,
          };
        }
        return {
          ...state,
          remainingSeconds: state.remainingSeconds - 1,
        };
      }
      case 'REVEAL': {
        return {
          ...state,
          status: 'revealed',
        };
      }
      case 'DISABLE': {
        return {
          ...state,
          status: 'inactive',
          remainingSeconds: null,
        };
      }
    }
  },
});

export type ExamPortalPhase = 'pin' | 'ready' | 'taking' | 'submitted';
export type ExamOfflineSyncStatus =
  | 'idle'
  | 'submitting'
  | 'offline_pending_sync'
  | 'retrying'
  | 'synced';

export interface ExamPortalLifecycleState extends TaggedState<ExamPortalPhase> {
  readonly syncStatus: ExamOfflineSyncStatus;
  readonly clientAttemptId: string;
}

export type ExamPortalLifecycleEvent =
  | { readonly type: 'LOAD_READY' }
  | { readonly type: 'START_TAKING'; readonly clientAttemptId: string }
  | { readonly type: 'RESTORE_TAKING'; readonly clientAttemptId: string }
  | { readonly type: 'SUBMIT_BEGIN' }
  | { readonly type: 'SUBMIT_QUEUED_OFFLINE' }
  | { readonly type: 'RETRY_SYNC' }
  | { readonly type: 'SUBMIT_SUCCEEDED' }
  | { readonly type: 'SUBMIT_FAILED' }
  | { readonly type: 'RESET_TO_PIN' };

/**
 * Canonical CBT Exam Portal state graph (`pin -> ready -> taking -> submitted` + offline `pending_sync` idempotency).
 * Prevents impossible shortcuts like jumping `pin -> submitted` or re-entering `taking` from `submitted` without starting/retrying properly.
 */
export const examPortalMachine = createMachine<
  ExamPortalLifecycleState,
  ExamPortalLifecycleEvent
>({
  id: 'exam-portal-lifecycle',
  title: 'CBT Exam Portal Submission & Offline Sync Lifecycle',
  domain: 'exam',
  files: [
    'src/machines/examLifecycleMachine.ts',
    'src/components/student/StudentExamPortal.tsx',
    'src/utils/examDraftStore.ts',
  ],
  invariants: [
    'Each `taking` session owns a unique `clientAttemptId` UUID for Migration 028 idempotent submission.',
    'Offline / network submit failures transition `syncStatus` to `offline_pending_sync` while keeping localStorage draft intact.',
    'Only valid transitions are allowed: `pin -> ready | taking | submitted`, `ready -> taking | pin`, `taking -> submitted | pin`, `submitted -> ready | pin`.',
  ],
  initialState: {
    status: 'pin',
    syncStatus: 'idle',
    clientAttemptId: '',
  },
  states: {
    pin: {
      label: 'Nhập mã PIN / Xác thực phiên',
      description: 'Học sinh nhập PIN 4-6 số hoặc tự động đăng nhập từ phiên StudentHub.',
      allowedNext: ['ready', 'taking', 'submitted'],
    },
    ready: {
      label: 'Phòng chờ (Kiểm tra loa & khôi phục draft)',
      description: 'Hiển thị thông tin đề, kiểm tra tai nghe và tùy chọn khôi phục bài làm dở.',
      allowedNext: ['taking', 'pin'],
    },
    taking: {
      label: 'Đang làm bài CBT',
      description: 'Đếm giờ, ghi log đổi đáp án / replay audio / pre-read hide, auto-save 250ms.',
      allowedNext: ['submitted', 'pin'],
    },
    submitted: {
      label: 'Đã nộp bài (Chấm & Review đáp án)',
      description: 'Hiển thị điểm chuẩn, X-Ray diff, giải thích ẩn mặc định và gửi câu yếu về Error Bank.',
      allowedNext: ['ready', 'pin'],
    },
  },
  transition(state, event) {
    switch (event.type) {
      case 'LOAD_READY':
        return { ...state, status: 'ready', syncStatus: 'idle' };
      case 'START_TAKING':
      case 'RESTORE_TAKING':
        return {
          status: 'taking',
          syncStatus: 'idle',
          clientAttemptId: event.clientAttemptId,
        };
      case 'SUBMIT_BEGIN':
        if (state.status !== 'taking') return state;
        return { ...state, syncStatus: 'submitting' };
      case 'SUBMIT_QUEUED_OFFLINE':
        if (state.status !== 'taking') return state;
        return { ...state, syncStatus: 'offline_pending_sync' };
      case 'RETRY_SYNC':
        return { ...state, syncStatus: 'retrying' };
      case 'SUBMIT_FAILED':
        return { ...state, syncStatus: 'idle' };
      case 'SUBMIT_SUCCEEDED':
        return { ...state, status: 'submitted', syncStatus: 'synced' };
      case 'RESET_TO_PIN':
        return { status: 'pin', syncStatus: 'idle', clientAttemptId: '' };
    }
  },
});

export type DocPlaceholderEvent = TaggedEvent<string>;
