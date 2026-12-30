import { dialogueMachine } from '../../machines/dialogueMachine';
import assert from 'node:assert/strict';
import {
  ALL_APP_STATE_MACHINES,
  createMachine,
  describeMachineMermaid,
  examPortalMachine,
  examPreReadMachine,
  fluency432Machine,
  generateRegistryMermaidSummary,
  normalizeModuleWorkflowState,
  readingSectionMachineSpec,
  resolveReadingSectionState,
  speakingPart2Machine,
  unifiedWorkflowMachine,
} from '../../machines';

// 1. Core runtime guard blocks illegal transitions safely & generates valid Mermaid
const customGuardMachine = createMachine<
  { status: 'draft' | 'published' | 'archived' },
  { type: 'PUBLISH' | 'ARCHIVE' | 'ILLEGAL_REOPEN' }
>({
  id: 'test-guard',
  title: 'Test Guard',
  domain: 'portal',
  files: ['src/machines/core.ts'],
  invariants: ['Archived cannot jump back to draft.'],
  initialState: { status: 'draft' },
  states: {
    draft: { description: 'Draft', allowedNext: ['published'] },
    published: { description: 'Published', allowedNext: ['archived'] },
    archived: { description: 'Archived', allowedNext: [] },
  },
  transition(_state, event) {
    if (event.type === 'PUBLISH') return { status: 'published' };
    if (event.type === 'ARCHIVE') return { status: 'archived' };
    return { status: 'draft' };
  },
});

assert.equal(customGuardMachine.canTransitionTo('draft', 'published'), true);
assert.equal(customGuardMachine.canTransitionTo('archived', 'draft'), false);

const origWarn = console.warn;
let warnedCount = 0;
console.warn = () => {
  warnedCount += 1;
};
const blockedState = customGuardMachine.safeTransition(
  { status: 'archived' },
  { type: 'ILLEGAL_REOPEN' }
);
console.warn = origWarn;
assert.deepEqual(blockedState, { status: 'archived' }, 'Illegal transition returns state unchanged');
assert.equal(warnedCount, 1);

const mermaid = describeMachineMermaid(readingSectionMachineSpec);
assert.ok(mermaid.includes('stateDiagram-v2'));
assert.ok(mermaid.includes('taking --> submitted_remediation_required'));

// 2. Speaking Part 2 atomic timer (`idle -> prep -> speak -> done`)
let p2 = speakingPart2Machine.initialState;
p2 = speakingPart2Machine.safeTransition(p2, {
  type: 'LOAD_TASK',
  prepSeconds: 2,
  speakingSeconds: 3,
});
assert.equal(p2.status, 'idle');
assert.equal(p2.secondsLeft, 2);

p2 = speakingPart2Machine.safeTransition(p2, { type: 'START_OR_TOGGLE' });
assert.equal(p2.status, 'prep');
assert.equal(p2.running, true);
assert.equal(p2.secondsLeft, 2);

p2 = speakingPart2Machine.safeTransition(p2, { type: 'TICK' });
assert.equal(p2.status, 'prep');
assert.equal(p2.secondsLeft, 1);

p2 = speakingPart2Machine.safeTransition(p2, { type: 'TICK' });
assert.equal(p2.status, 'speak', 'Prep reaching 0 atomically transitions to speak');
assert.equal(p2.running, true);
assert.equal(p2.secondsLeft, 3);

// Pause & resume preserves exact seconds
p2 = speakingPart2Machine.safeTransition(p2, { type: 'START_OR_TOGGLE' });
assert.equal(p2.running, false);
p2 = speakingPart2Machine.safeTransition(p2, { type: 'TICK' });
assert.equal(p2.secondsLeft, 3, 'Paused timer ignores TICK');
p2 = speakingPart2Machine.safeTransition(p2, { type: 'START_OR_TOGGLE' });
assert.equal(p2.running, true);

p2 = speakingPart2Machine.safeTransition(p2, { type: 'TICK' });
p2 = speakingPart2Machine.safeTransition(p2, { type: 'TICK' });
p2 = speakingPart2Machine.safeTransition(p2, { type: 'TICK' });
assert.equal(p2.status, 'done');
assert.equal(p2.running, false);
assert.equal(p2.secondsLeft, 0);

// Skip prep -> speak & Reset
p2 = speakingPart2Machine.safeTransition(p2, { type: 'START_OR_TOGGLE' });
p2 = speakingPart2Machine.safeTransition(p2, { type: 'SKIP_TO_SPEAK' });
assert.equal(p2.status, 'speak');
assert.equal(p2.secondsLeft, 3);
p2 = speakingPart2Machine.safeTransition(p2, { type: 'RESET' });
assert.equal(p2.status, 'idle');
assert.equal(p2.running, false);
assert.equal(p2.secondsLeft, 2);

// 3. Speaking Fluency 4/3/2 chained timer (`[2, 2, 2] -> round 0 -> round 1 -> round 2 -> done`)
let f432 = fluency432Machine.initialState;
f432 = fluency432Machine.safeTransition(f432, { type: 'RESET_ALL', rounds: [2, 2, 2] });
f432 = fluency432Machine.safeTransition(f432, { type: 'TOGGLE' });
assert.equal(f432.status, 'running');
assert.equal(f432.roundIdx, 0);

f432 = fluency432Machine.safeTransition(f432, { type: 'TICK' });
assert.equal(f432.secondsLeft, 1);
f432 = fluency432Machine.safeTransition(f432, { type: 'TICK' });
assert.equal(f432.roundIdx, 1, 'Round 0 expiry atomically advances to round 1');
assert.equal(f432.running, true);

f432 = fluency432Machine.safeTransition(f432, { type: 'TICK' });
f432 = fluency432Machine.safeTransition(f432, { type: 'TICK' });
assert.equal(f432.roundIdx, 2);
f432 = fluency432Machine.safeTransition(f432, { type: 'TICK' });
f432 = fluency432Machine.safeTransition(f432, { type: 'TICK' });
assert.equal(f432.status, 'done');
assert.equal(f432.running, false);
assert.equal(f432.secondsLeft, 0);

// 4. Exam Pre-Read Hide & Exam Portal Lifecycle
let pre = examPreReadMachine.initialState;
pre = examPreReadMachine.safeTransition(pre, { type: 'CONFIGURE_DURATION', durationSeconds: 2 });
assert.equal(pre.status, 'inactive');
pre = examPreReadMachine.safeTransition(pre, { type: 'START', durationSeconds: 2 });
assert.equal(pre.status, 'running');
pre = examPreReadMachine.safeTransition(pre, { type: 'TICK' });
assert.equal(pre.remainingSeconds, 1);
pre = examPreReadMachine.safeTransition(pre, { type: 'TICK' });
assert.equal(pre.status, 'expired');
assert.equal(pre.remainingSeconds, 0);
pre = examPreReadMachine.safeTransition(pre, { type: 'REVEAL' });
assert.equal(pre.status, 'revealed');

let portal = examPortalMachine.initialState;
portal = examPortalMachine.safeTransition(portal, { type: 'LOAD_READY' });
assert.equal(portal.status, 'ready');
portal = examPortalMachine.safeTransition(portal, {
  type: 'START_TAKING',
  clientAttemptId: 'attempt-uuid-1',
});
assert.equal(portal.status, 'taking');
portal = examPortalMachine.safeTransition(portal, { type: 'SUBMIT_QUEUED_OFFLINE' });
assert.equal(portal.syncStatus, 'offline_pending_sync');
portal = examPortalMachine.safeTransition(portal, { type: 'SUBMIT_SUCCEEDED' });
assert.equal(portal.status, 'submitted');
assert.equal(portal.syncStatus, 'synced');

// 5. Reading Section 10-state resolver
const readOnlyUnread = resolveReadingSectionState({
  hasStoryPanel: true,
  hasActivities: false,
  submissionStatus: null,
});
assert.equal(readOnlyUnread.status, 'read_only_unread');
assert.equal(readOnlyUnread.layout, 'single_story');
assert.equal(readOnlyUnread.isSplitLayout, false);
assert.equal(readOnlyUnread.canRetry, false);
assert.equal(readOnlyUnread.showDraftButton, false);

const readOnlyDone = resolveReadingSectionState({
  hasStoryPanel: true,
  hasActivities: false,
  submissionStatus: 'submitted',
});
assert.equal(readOnlyDone.status, 'read_only_completed');
assert.equal(readOnlyDone.layout, 'single_story');
assert.equal(readOnlyDone.canRetry, false);

const remediationLocked = resolveReadingSectionState({
  hasStoryPanel: true,
  hasActivities: true,
  submissionStatus: 'submitted',
  gradingStatus: 'auto_graded',
  hasAnyRemediation: true,
  allRemediationCompleted: false,
});
assert.equal(remediationLocked.status, 'submitted_remediation_required');
assert.equal(remediationLocked.isSplitLayout, true);
assert.equal(remediationLocked.canRetry, false, 'Remediation locks checkbox retry');

const teacherRedo = resolveReadingSectionState({
  hasStoryPanel: true,
  hasActivities: true,
  submissionStatus: 'submitted',
  isRedoPendingByTeacher: true,
});
assert.equal(teacherRedo.status, 'redo_required_by_teacher');
assert.equal(teacherRedo.canRetry, false);

const pendingTeacher = resolveReadingSectionState({
  hasStoryPanel: false,
  hasActivities: true,
  submissionStatus: 'submitted',
  gradingStatus: 'pending_review',
  hasManualActivity: true,
});
assert.equal(pendingTeacher.status, 'submitted_pending_teacher');
assert.equal(pendingTeacher.layout, 'single_exercises');
assert.equal(pendingTeacher.canRetry, true);

// 6. Cross-Module Pedagogical Workflow Normalizer across all 7 modules
assert.equal(
  normalizeModuleWorkflowState({ module: 'exam', submissionStatus: 'submitted' }).actor,
  'teacher'
);
assert.equal(
  normalizeModuleWorkflowState({ module: 'exam', submissionStatus: 'needs_redo' }).status,
  'needs_student_action'
);
assert.equal(
  normalizeModuleWorkflowState({
    module: 'reading',
    submissionStatus: 'submitted',
    gradingStatus: 'pending_review',
  }).needsTeacherAction,
  true
);
assert.equal(
  normalizeModuleWorkflowState({
    module: 'writing',
    workflowStatus: 'needs_redo',
  }).needsStudentAction,
  true
);
assert.equal(
  normalizeModuleWorkflowState({
    module: 'speaking',
    workflowStatus: 'completed',
  }).status,
  'completed'
);
assert.equal(
  normalizeModuleWorkflowState({
    module: 'structure_clinic',
    workflowStatus: 'submitted_pending',
  }).actor,
  'teacher'
);
assert.equal(
  normalizeModuleWorkflowState({
    module: 'listening_redo',
    workflowStatus: 'in_progress',
  }).status,
  'in_progress'
);
assert.equal(
  normalizeModuleWorkflowState({
    module: 'error_redo',
    workflowStatus: 'completed',
  }).actor,
  'none'
);
assert.equal(
  unifiedWorkflowMachine.canTransitionTo('awaiting_teacher', 'needs_student_action'),
  true
);

// A delayed result cannot switch a new draft back to feedback.
let dialogue = dialogueMachine.safeTransition(dialogueMachine.initialState, { type: 'READ' });
for (let i=0; i<100; i++) {
  dialogue = dialogueMachine.safeTransition(dialogue, {type:'CHECK'});
  assert.equal(dialogue.status,'checking');
  dialogue = dialogueMachine.safeTransition(dialogue, {type:'RESULT', solved:i===99});
  assert.deepEqual(dialogue, {status:'feedback',verdict:i===99});
}
dialogue = dialogueMachine.safeTransition(dialogue, {type:'ROLE'});
assert.equal(dialogue.status,'role');
dialogue = dialogueMachine.safeTransition(dialogue, {type:'READ'});
assert.deepEqual(dialogueMachine.safeTransition(dialogue,{type:'RESULT',solved:true}),{status:'read'});
assert.equal(dialogueMachine.canTransitionTo('role', 'checking'), false);
// 7. Central Registry completeness & uniqueness (all 15 machines)
assert.equal(ALL_APP_STATE_MACHINES.length, 15);
const uniqueIds = new Set(ALL_APP_STATE_MACHINES.map((m) => m.id));
assert.equal(uniqueIds.size, 15, 'All 15 state machines must have unique IDs');
for (const entry of ALL_APP_STATE_MACHINES) {
  assert.ok(entry.files.length >= 1, `${entry.id} lists files`);
  assert.ok(entry.states.length >= 2, `${entry.id} lists >= 2 states`);
  assert.ok(entry.invariants.length >= 1, `${entry.id} lists invariants`);
  assert.ok(entry.mermaid.includes('stateDiagram-v2'), `${entry.id} has valid Mermaid`);
}
assert.ok(generateRegistryMermaidSummary().includes('reading-section'));

console.log('✓ stateMachines.test.ts: All 15 state machines, atomic timer reducers, reading layout resolver & registry assertions passed!');
