import { createMachine, type TaggedState } from './core';

export type SpeakingPart2Status = 'idle' | 'prep' | 'speak' | 'done';

export interface SpeakingPart2State extends TaggedState<SpeakingPart2Status> {
  readonly running: boolean;
  readonly secondsLeft: number;
  readonly prepSeconds: number;
  readonly speakingSeconds: number;
}

export type SpeakingPart2Event =
  | { readonly type: 'LOAD_TASK'; readonly prepSeconds: number; readonly speakingSeconds: number }
  | { readonly type: 'START_OR_TOGGLE' }
  | { readonly type: 'SKIP_TO_SPEAK' }
  | { readonly type: 'TICK' }
  | { readonly type: 'RESET' };

function clampPositiveSec(val: number, fallback: number): number {
  const rounded = Math.round(Number(val) || 0);
  return rounded > 0 ? rounded : fallback;
}

/**
 * Atomic 2-phase IELTS Speaking Part 2 timer machine (`idle -> prep -> speak -> done`).
 * Replaces nested `setP2Phase` + `setP2Running` inside `setP2SecondsLeft` updaters so React StrictMode never skips phases.
 */
export const speakingPart2Machine = createMachine<SpeakingPart2State, SpeakingPart2Event>({
  id: 'speaking-part2-timer',
  title: 'Speaking IELTS Part 2 Two-Phase Countdown',
  domain: 'speaking',
  files: [
    'src/machines/speakingTimerMachine.ts',
    'src/components/speaking/StudentSpeakingPortal.tsx',
  ],
  invariants: [
    'When `prep` reaches 0 on TICK, atomically enters `speak` with `speakingSeconds` and keeps `running: true`.',
    'When `speak` reaches 0 on TICK, atomically enters `done` with `running: false` and `secondsLeft: 0`.',
    'Pause/Resume (`START_OR_TOGGLE` during `prep` or `speak`) toggles `running` without changing `status` or losing `secondsLeft`.',
  ],
  initialState: {
    status: 'idle',
    running: false,
    secondsLeft: 60,
    prepSeconds: 60,
    speakingSeconds: 120,
  },
  states: {
    idle: {
      label: 'Sẵn sàng',
      description: 'Chờ học sinh bấm Bắt đầu 1p + 2p hoặc Nói luôn.',
      allowedNext: ['prep', 'speak'],
    },
    prep: {
      label: 'Chuẩn bị từ khóa (1 phút)',
      description: 'Đếm ngược chuẩn bị; hết giờ tự động chuyển thẳng sang Nói.',
      allowedNext: ['speak', 'idle'],
    },
    speak: {
      label: 'Đang nói (Ghi âm)',
      description: 'Đếm ngược thời gian nói; hết giờ dừng đồng hồ ở trạng thái done.',
      allowedNext: ['done', 'idle'],
    },
    done: {
      label: 'Hoàn tất lượt nói',
      description: 'Học sinh có thể bấm Đặt lại hoặc Bắt đầu lượt mới.',
      allowedNext: ['prep', 'idle'],
    },
  },
  transition(state, event) {
    switch (event.type) {
      case 'LOAD_TASK': {
        const prep = clampPositiveSec(event.prepSeconds, 60);
        const speak = clampPositiveSec(event.speakingSeconds, 120);
        return {
          status: 'idle',
          running: false,
          secondsLeft: prep,
          prepSeconds: prep,
          speakingSeconds: speak,
        };
      }
      case 'START_OR_TOGGLE': {
        if (state.status === 'idle' || state.status === 'done') {
          return {
            ...state,
            status: 'prep',
            secondsLeft: state.prepSeconds,
            running: true,
          };
        }
        return {
          ...state,
          running: !state.running,
        };
      }
      case 'SKIP_TO_SPEAK': {
        if (state.status !== 'prep' && state.status !== 'idle') {
          return state;
        }
        return {
          ...state,
          status: 'speak',
          secondsLeft: state.speakingSeconds,
        };
      }
      case 'RESET': {
        return {
          ...state,
          status: 'idle',
          running: false,
          secondsLeft: state.prepSeconds,
        };
      }
      case 'TICK': {
        if (!state.running) return state;
        if (state.secondsLeft > 1) {
          return {
            ...state,
            secondsLeft: state.secondsLeft - 1,
          };
        }
        if (state.status === 'prep') {
          return {
            ...state,
            status: 'speak',
            secondsLeft: state.speakingSeconds,
            running: true,
          };
        }
        if (state.status === 'speak') {
          return {
            ...state,
            status: 'done',
            secondsLeft: 0,
            running: false,
          };
        }
        return { ...state, running: false, secondsLeft: 0 };
      }
    }
  },
});

export type Fluency432Status = 'idle' | 'running' | 'paused' | 'done';

export interface Fluency432State extends TaggedState<Fluency432Status> {
  readonly roundIdx: number;
  readonly secondsLeft: number;
  readonly running: boolean;
  readonly rounds: readonly number[];
}

export type Fluency432Event =
  | { readonly type: 'TOGGLE' }
  | { readonly type: 'TICK' }
  | { readonly type: 'SELECT_ROUND'; readonly roundIdx: number }
  | { readonly type: 'RESET_ROUND' }
  | { readonly type: 'RESET_ALL'; readonly rounds?: readonly number[] };

export const DEFAULT_FLUENCY_432_ROUNDS: readonly number[] = [240, 180, 120];

/**
 * Atomic 3-round Fluency 4/3/2 chained timer (`240s -> 180s -> 120s -> done`).
 */
export const fluency432Machine = createMachine<Fluency432State, Fluency432Event>({
  id: 'speaking-fluency-432-timer',
  title: 'Speaking Fluency 4-3-2 Chained Round Timer',
  domain: 'speaking',
  files: [
    'src/machines/speakingTimerMachine.ts',
    'src/components/speaking/StudentSpeakingPortal.tsx',
  ],
  invariants: [
    'Completing round 0 or 1 on TICK atomically advances `roundIdx + 1` with `rounds[roundIdx + 1]` and keeps `running: true`.',
    'Completing the last round sets `status: done`, `running: false`, `secondsLeft: 0`.',
  ],
  initialState: {
    status: 'idle',
    roundIdx: 0,
    secondsLeft: DEFAULT_FLUENCY_432_ROUNDS[0],
    running: false,
    rounds: DEFAULT_FLUENCY_432_ROUNDS,
  },
  states: {
    idle: {
      label: 'Chưa chạy',
      description: 'Đang chờ bắt đầu vòng hiện tại.',
      allowedNext: ['running', 'idle'],
    },
    running: {
      label: 'Đang đếm ngược vòng nói',
      description: 'Tự động nối sang vòng tiếp theo (4p -> 3p -> 2p) khi hết giờ.',
      allowedNext: ['paused', 'idle', 'done'],
    },
    paused: {
      label: 'Tạm dừng',
      description: 'Giữ nguyên số giây còn lại của vòng đang tập.',
      allowedNext: ['running', 'idle'],
    },
    done: {
      label: 'Hoàn thành cả 3 vòng 4/3/2',
      description: 'Đã chạy hết vòng cuối cùng.',
      allowedNext: ['idle', 'running'],
    },
  },
  transition(state, event) {
    const safeRounds =
      state.rounds.length > 0 ? state.rounds : DEFAULT_FLUENCY_432_ROUNDS;

    switch (event.type) {
      case 'RESET_ALL': {
        const nextRounds =
          event.rounds && event.rounds.length > 0
            ? event.rounds
            : DEFAULT_FLUENCY_432_ROUNDS;
        return {
          status: 'idle',
          roundIdx: 0,
          secondsLeft: nextRounds[0],
          running: false,
          rounds: nextRounds,
        };
      }
      case 'SELECT_ROUND': {
        const idx = Math.max(0, Math.min(safeRounds.length - 1, event.roundIdx));
        return {
          ...state,
          status: 'idle',
          roundIdx: idx,
          secondsLeft: safeRounds[idx],
          running: false,
        };
      }
      case 'RESET_ROUND': {
        const curSec = safeRounds[state.roundIdx] ?? safeRounds[0];
        return {
          ...state,
          status: 'idle',
          secondsLeft: curSec,
          running: false,
        };
      }
      case 'TOGGLE': {
        if (state.status === 'done') {
          return {
            ...state,
            status: 'running',
            roundIdx: 0,
            secondsLeft: safeRounds[0],
            running: true,
          };
        }
        if (state.running) {
          return {
            ...state,
            status: 'paused',
            running: false,
          };
        }
        return {
          ...state,
          status: 'running',
          running: true,
        };
      }
      case 'TICK': {
        if (!state.running) return state;
        if (state.secondsLeft > 1) {
          return {
            ...state,
            secondsLeft: state.secondsLeft - 1,
          };
        }
        if (state.roundIdx < safeRounds.length - 1) {
          const nextIdx = state.roundIdx + 1;
          return {
            ...state,
            status: 'running',
            roundIdx: nextIdx,
            secondsLeft: safeRounds[nextIdx],
            running: true,
          };
        }
        return {
          ...state,
          status: 'done',
          secondsLeft: 0,
          running: false,
        };
      }
    }
  },
});
