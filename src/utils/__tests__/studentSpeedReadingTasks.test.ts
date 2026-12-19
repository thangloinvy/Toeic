import assert from 'node:assert/strict';
import type { SpeedReadingTaskRecord, SpeedReadingAttemptRecord, StudentSpeedReadingHubPayload } from '../../types';
import { groupSpeedReadingTasks, getSpeedReadingTaskStatus } from '../studentSpeedReadingTasks';

const task = (id: string, classIds: string[] = []): SpeedReadingTaskRecord => ({
  id, title: 'Same title', assigned_student_ids: [], target_class_ids: classIds,
  topic: '', cefr_level: 'B1', track: 'general', status: 'published',
  passage_text: 'A short passage.', word_count: 3,
  enabled_modes: { guided_pacer: true, timed_wpm: false, skim_scan: false, sequence_order: ['guided_pacer'] },
  pacer_config: { initial_wpm: 120, target_wpm: 180, unit_mode: 'chunk' },
  comprehension_questions: [], scan_items: [], allow_self_practice: true,
  created_at: '2026-01-01T00:00:00Z',
});
const attempt = (task_id: string, attempt_context: SpeedReadingAttemptRecord['attempt_context'],
  wpm_score: number, is_suspicious_wpm = false) => ({
  task_id, attempt_context, wpm_score, is_suspicious_wpm,
} as SpeedReadingAttemptRecord);

const assignment = task('class', ['class-one']);
const first = { ...task('direct'), assigned_student_ids: ['student-one'] };
const optional = task('optional');
const practiced = task('practiced');
const historical = task('formerly-assigned');
const payload: StudentSpeedReadingHubPayload = {
  student: { id: 'student-one', name: 'Test' },
  assigned_tasks: [assignment, first, practiced, historical],
  self_practice_tasks: [assignment, optional, first, practiced, historical, optional],
  attempts: [attempt('practiced', 'self_practice', 180), attempt('formerly-assigned', 'homework', 170)],
};
assert.deepEqual(groupSpeedReadingTasks(payload), {
  assignedTasks: [assignment, first, historical], selfPracticeTasks: [optional, practiced],
});
assert.deepEqual(groupSpeedReadingTasks(null), { assignedTasks: [], selfPracticeTasks: [] });
assert.equal(groupSpeedReadingTasks({ ...payload, student: { ...payload.student, is_test_student: true } })
  .assignedTasks.some(({ id }) => id === practiced.id), true);

const attempts = [attempt('class', 'self_practice', 210), attempt('class', 'homework', 900, true)];
assert.deepEqual(getSpeedReadingTaskStatus(attempts.slice(0, 1), 'class', 'homework'),
  { bestWpm: 210, submitted: false, actionLabel: 'Làm bài' });
assert.deepEqual(getSpeedReadingTaskStatus(attempts, 'class', 'homework'),
  { bestWpm: 210, submitted: true, actionLabel: 'Làm lại' });
assert.equal(getSpeedReadingTaskStatus(attempts, 'optional', 'self_practice').actionLabel, 'Bắt đầu tự luyện');
