import { loadDemoSnapshot, saveDemoSnapshot, makeId } from './storage';
import { AddStudentScoreCheckpointInput, ProgressCalculationResult, StudentRecord, StudentRoadmapConfigInput, StudentScoreCheckpointRecord } from '../../types';
import { buildStudentProgressSummaryFromWorkspace, calculateStudentProgress } from '../../utils/progressEngine';

export function demoGetTeacherStudentProgress(
  studentId: string
): ProgressCalculationResult | null {
  const snap = loadDemoSnapshot();
  const summary = buildStudentProgressSummaryFromWorkspace(snap, studentId);
  return summary ? calculateStudentProgress(summary) : null;
}

export function demoGetStudentProgressByPin(
  pin: string,
  studentId?: string | null
): ProgressCalculationResult | null {
  const snap = loadDemoSnapshot();
  const normalizedPin = pin.trim().toUpperCase();
  const student = studentId
    ? snap.students.find((s) => s.id === studentId)
    : snap.students.find((s) => s.pin_code.trim().toUpperCase() === normalizedPin);
  if (!student) return null;
  const summary = buildStudentProgressSummaryFromWorkspace(snap, student.id);
  return summary ? calculateStudentProgress(summary) : null;
}

export function demoUpdateStudentRoadmapConfig(
  studentId: string,
  config: StudentRoadmapConfigInput
): StudentRecord | null {
  const snap = loadDemoSnapshot();
  let updated: StudentRecord | null = null;
  snap.students = snap.students.map((s) => {
    if (s.id !== studentId) return s;
    const nextTarget = config.target_score ?? s.target_score;
    updated = {
      ...s,
      ...config,
      target_score: nextTarget,
      buffer_target_score:
        config.buffer_target_score !== undefined
          ? config.buffer_target_score
          : s.buffer_target_score ?? nextTarget + 50,
    };
    return updated;
  });
  if (updated) {
    saveDemoSnapshot(snap);
  }
  return updated;
}

export function demoAddScoreCheckpoint(
  studentId: string,
  payload: AddStudentScoreCheckpointInput
): StudentScoreCheckpointRecord {
  const snap = loadDemoSnapshot();
  const listening = Math.max(5, Math.min(495, Math.round(payload.listening_score)));
  const reading = Math.max(5, Math.min(495, Math.round(payload.reading_score)));
  const total = listening + reading;
  const record: StudentScoreCheckpointRecord = {
    id: makeId('scp'),
    student_id: studentId,
    checkpoint_type: payload.checkpoint_type,
    session_number: payload.session_number ?? null,
    title: payload.title.trim() || 'Kiểm tra chốt mốc',
    listening_score: listening,
    reading_score: reading,
    total_score: total,
    lucky_guess_rate:
      payload.lucky_guess_rate === undefined || payload.lucky_guess_rate === null
        ? null
        : Number(payload.lucky_guess_rate),
    is_official_full_test: Boolean(
      payload.is_official_full_test || payload.checkpoint_type === 'full_test'
    ),
    note: payload.note ?? null,
    recorded_at: payload.recorded_at || new Date().toISOString(),
  };

  snap.studentScoreCheckpoints = [record, ...(snap.studentScoreCheckpoints ?? [])];
  if (payload.sync_current_score || payload.completed_sessions !== undefined) {
    snap.students = snap.students.map((s) => {
      if (s.id !== studentId) return s;
      return {
        ...s,
        ...(payload.sync_current_score
          ? { current_listening: listening, current_reading: reading }
          : {}),
        ...(payload.completed_sessions !== undefined
          ? { completed_sessions: Math.max(0, Math.round(payload.completed_sessions)) }
          : {}),
      };
    });
  }
  saveDemoSnapshot(snap);
  return record;
}

export function demoDeleteScoreCheckpoint(checkpointId: string): void {
  const snap = loadDemoSnapshot();
  const targetCp = (snap.studentScoreCheckpoints ?? []).find((cp) => cp.id === checkpointId);
  snap.studentScoreCheckpoints = (snap.studentScoreCheckpoints ?? []).filter(
    (cp) => cp.id !== checkpointId
  );
  // Đồng bộ xóa luôn nếu trùng id legacy checkpoint
  snap.checkpoints = (snap.checkpoints ?? []).filter((cp) => cp.id !== checkpointId);

  if (targetCp) {
    const remaining = (snap.studentScoreCheckpoints ?? [])
      .filter((cp) => cp.student_id === targetCp.student_id)
      .sort((a, b) => (b.recorded_at || '').localeCompare(a.recorded_at || ''));
    const fallback = remaining[0];
    if (fallback) {
      snap.students = snap.students.map((s) =>
        s.id === targetCp.student_id
          ? {
              ...s,
              current_listening: fallback.listening_score,
              current_reading: fallback.reading_score,
            }
          : s
      );
    }
  }
  saveDemoSnapshot(snap);
}
