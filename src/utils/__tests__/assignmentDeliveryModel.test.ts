import assert from 'node:assert/strict';
import {
  DELIVERY_MODE_PRESETS,
  buildAssignmentPreflightCheck,
  computeClassSelectedCount,
  getExistingRecipientSets,
  isListeningQuestionRequiringAudio,
  questionHasAnswerKey,
} from '../assignmentDeliveryModel';
import { INITIAL_DEMO_SNAPSHOT } from '../../data/demoSeed';
import type { AssignmentRecord, QuestionRecord } from '../../types';

console.log('Running assignmentDeliveryModel.test.ts...');

const snap = structuredClone(INITIAL_DEMO_SNAPSHOT);
const assign: AssignmentRecord = {
  ...snap.assignments[0],
  id: 'a-test',
  code: 'TST-01',
  title: 'Ôn tập cuối tuần',
  target_class_ids: ['c1'],
  assigned_student_ids: ['s1'],
};

const mkQ = (overrides: Partial<QuestionRecord>): QuestionRecord => ({
  id: 'q1',
  assignment_id: 'a-test',
  order_index: 1,
  part: 5,
  source_label: 'test',
  question_text: 'Sample question',
  options: { A: 'a', B: 'b', C: 'c', D: 'd' },
  correct_option: 'A',
  explanation: 'Because A.',
  ...overrides,
});

// 1. Preset defaults match spec (Practice, Homework, Exam)
assert.equal(DELIVERY_MODE_PRESETS.practice.maxAttempts, 0);
assert.equal(DELIVERY_MODE_PRESETS.practice.showResultImmediately, true);
assert.equal(DELIVERY_MODE_PRESETS.homework.requireDueDate, true);
assert.equal(DELIVERY_MODE_PRESETS.homework.allowLateSubmit, true);
assert.equal(DELIVERY_MODE_PRESETS.exam.maxAttempts, 1);
assert.equal(DELIVERY_MODE_PRESETS.exam.allowPause, false);
assert.equal(DELIVERY_MODE_PRESETS.exam.showResultImmediately, false);

// 2. Listening audio & answer key detection
assert.equal(isListeningQuestionRequiringAudio(mkQ({ part: 1 })), true);
assert.equal(isListeningQuestionRequiringAudio(mkQ({ part: 4 })), true);
assert.equal(isListeningQuestionRequiringAudio(mkQ({ part: 5 })), false);
assert.equal(isListeningQuestionRequiringAudio(mkQ({ part: 5, skill_section: 'listening' })), true);
assert.equal(questionHasAnswerKey(mkQ({ correct_option: 'B' })), true);
assert.equal(questionHasAnswerKey(mkQ({ correct_option: '', accepted_answers: [] })), false);

// 3. Strict pre-flight gate BLOCKS missing audio, missing key, zero recipients, past due date
const blocked = buildAssignmentPreflightCheck({
  assignment: assign,
  questions: [
    mkQ({ id: 'q1', part: 2, audio_url: null, explanation: '' }),
    mkQ({ id: 'q2', part: 5, correct_option: '', accepted_answers: [] }),
  ],
  recipientIds: ['s1'],
  dueAtLocal: new Date(Date.now() - 3600_000).toISOString(),
  alreadyAssignedIds: new Set(['s1']),
  completedStudentIds: new Set(['s1']),
});
assert.equal(blocked.canDeliver, false);
assert.deepEqual(
  blocked.blockers.map((b) => b.id).sort(),
  ['missing-answer-key', 'missing-listening-audio', 'past-due-date']
);
assert.equal(blocked.blockers.find((b) => b.id === 'missing-listening-audio')?.questionIndex, 0);
assert.equal(blocked.blockers.find((b) => b.id === 'missing-answer-key')?.questionIndex, 1);
assert.deepEqual(
  blocked.warnings.map((w) => w.id).sort(),
  ['already-assigned', 'already-completed', 'missing-explanation']
);

// 4. Clean assignment passes pre-flight
const clean = buildAssignmentPreflightCheck({
  assignment: assign,
  questions: [
    mkQ({ id: 'q1', part: 2, audio_url: 'https://example.com/a.mp3', explanation: 'Clear' }),
  ],
  recipientIds: ['s2'],
  dueAtLocal: new Date(Date.now() + 86_400_000).toISOString(),
});
assert.equal(clean.canDeliver, true);
assert.equal(clean.blockers.length, 0);
assert.equal(clean.warnings.length, 0);

// 5. Real per-class selected count (never shows 0 when class is checked!)
const classes = [
  { id: 'c1', name: 'Toeic 600', primary_track: 'toeic' as const, supported_tracks: ['toeic' as const], color: '#4f46e5', is_archived: false, created_at: '2026-01-01' },
];
const students = [
  { ...snap.students[0], id: 's1', name: 'A', is_test_student: false },
  { ...snap.students[0], id: 's2', name: 'B', is_test_student: false },
  { ...snap.students[0], id: 's3', name: 'C', is_test_student: false },
];
const members = [
  { id: 'm1', class_id: 'c1', student_id: 's1', joined_at: '2026-01-01' },
  { id: 'm2', class_id: 'c1', student_id: 's2', joined_at: '2026-01-01' },
  { id: 'm3', class_id: 'c1', student_id: 's3', joined_at: '2026-01-01' },
];
assert.deepEqual(
  computeClassSelectedCount('c1', ['c1'], [], ['s3'], classes, members, students),
  { selected: 2, total: 3 }
);

const existingSets = getExistingRecipientSets(
  assign,
  [{ ...snap.submissions[0], assignment_id: 'a-test', student_id: 's2' }],
  members,
  students
);
assert.deepEqual([...existingSets.alreadyAssignedIds].sort(), ['s1', 's2', 's3']);
assert.deepEqual([...existingSets.completedStudentIds], ['s2']);

console.log('✓ All assignmentDeliveryModel tests passed!');
