import type { SpeedReadingAttemptContext, SpeedReadingAttemptRecord, SpeedReadingTaskRecord, StudentSpeedReadingHubPayload } from '../types';

export function groupSpeedReadingTasks(payload: StudentSpeedReadingHubPayload | null) {
  const assigned = new Map<string, SpeedReadingTaskRecord>();
  const optional = new Map<string, SpeedReadingTaskRecord>();
  for (const task of payload?.self_practice_tasks ?? []) optional.set(task.id, task);
  const homeworkIds = new Set(payload?.attempts
    .filter((attempt) => attempt.attempt_context === 'homework')
    .map((attempt) => attempt.task_id));
  for (const task of payload?.assigned_tasks ?? []) {
    // The service also returns formerly opened tasks in assigned_tasks for history.
    // An open library task with no recipients and no homework remains optional.
    if (
      optional.has(task.id) &&
      !payload?.student.is_demo_account &&
      !payload?.student.is_test_student &&
      !task.assigned_student_ids.length &&
      !task.target_class_ids.length &&
      !homeworkIds.has(task.id)
    ) continue;
    assigned.set(task.id, task);
    optional.delete(task.id);
  }
  return { assignedTasks: [...assigned.values()], selfPracticeTasks: [...optional.values()] };
}

export function getSpeedReadingTaskStatus(
  attempts: SpeedReadingAttemptRecord[],
  taskId: string,
  context: SpeedReadingAttemptContext
) {
  const matching = attempts.filter((attempt) => attempt.task_id === taskId);
  const submitted = context === 'homework' &&
    matching.some((attempt) => attempt.attempt_context === 'homework');
  const bestWpm = matching.reduce((best, attempt) =>
    attempt.is_suspicious_wpm ? best : Math.max(best, attempt.wpm_score ?? attempt.pacer_max_wpm ?? 0), 0);
  const actionLabel = context === 'homework'
    ? (submitted ? 'Làm lại' : 'Làm bài')
    : (matching.length ? 'Luyện lại' : 'Bắt đầu tự luyện');
  return { bestWpm, submitted, actionLabel };
}

