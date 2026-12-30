import { createMachine } from './core';

type Status = 'arrange' | 'read' | 'role' | 'checking' | 'feedback';
type State = { status: Status; verdict?: boolean; error?: boolean };
type Event = { type: 'ARRANGE' | 'READ' | 'ROLE' | 'CHECK' | 'FAILED' } | { type: 'RESULT'; solved: boolean };

// Submission belongs to the reading section. A check is always reversible and read-only.
export const dialogueMachine = createMachine<State, Event>({
  id: 'reading-dialogue', domain: 'reading', title: 'Xếp hội thoại và tự luyện',
  files: ['src/components/reading/DialogueExerciseBoard.tsx'],
  invariants: ['Một kết quả cho cả đoạn', 'Không giới hạn số lần thử', 'Luyện lại giữ nguyên bài đã nộp'],
  initialState: { status: 'arrange' },
  states: {
    arrange: { description: 'Chọn câu và người nói', allowedNext: ['read'] },
    read: { description: 'Đọc lại và sửa', allowedNext: ['arrange','role','checking'] },
    role: { description: 'Đọc theo bài của học sinh', allowedNext: ['read'] },
    checking: { description: 'Chờ kiểm tra', allowedNext: ['feedback','read'] },
    feedback: { description: 'Kết quả chung', allowedNext: ['read','arrange','checking','role'] },
  },
  transition(state,event) {
    switch (event.type) {
      case 'ARRANGE': return { status: 'arrange' };
      case 'READ': return { status: 'read' };
      case 'ROLE': return { status: 'role' };
      case 'CHECK': return { status: 'checking' };
      case 'RESULT': return state.status === 'checking' ? { status: 'feedback', verdict: event.solved } : state;
      case 'FAILED': return state.status === 'checking' ? { status: 'read', error: true } : state;
    }
  },
});
