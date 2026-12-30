import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getErrorInterventionStatus } from '../errorInterventionStore';
import type { ErrorBankRecord, ErrorRedoTaskRecord, ListeningRedoWithSubmission } from '../../types';

const NOW_MS = Date.parse('2026-12-20T03:00:00Z');

const makeErr = (overrides: Partial<ErrorBankRecord> = {}): ErrorBankRecord => ({
  id: 'eb-1',
  student_id: 'stu-1',
  question_id: 'q-1',
  part: 5,
  source_label: 'ETS Test 1',
  question_text: 'Sample question',
  options: { A: '1', B: '2', C: '3', D: '4' },
  selected_option: 'A',
  correct_option: 'B',
  explanation: '',
  error_tags: [],
  teacher_note: '',
  status: 'new',
  consecutive_correct_count: 0,
  wrong_count: 1,
  visual_chunks: [],
  created_at: '2026-12-19T00:00:00Z',
  updated_at: '2026-12-19T00:00:00Z',
  ...overrides,
});

const makeTargeted = (overrides: Partial<ErrorRedoTaskRecord> = {}): ErrorRedoTaskRecord => ({
  id: 'tr-1',
  student_id: 'stu-1',
  title: 'Làm lại câu sai chọn lọc #1 — An',
  track: 'toeic',
  shuffle_options: true,
  require_evidence: false,
  items: [
    {
      error_bank_id: 'eb-1',
      question_id: 'q-1',
      assignment_id: null,
      part: 5,
      source_label: 'ETS Test 1',
      question_number: 101,
      passage_group_key: '',
      group_range_label: null,
      sibling_total_count: 0,
      has_shared_context: false,
      passage_text: null,
      audio_url: null,
      audio_script: null,
      non_target_blanks: [],
      question_text: 'Sample question',
      options: { A: '1', B: '2', C: '3', D: '4' },
      original_wrong_option: 'A',
      evidence_sentence: null,
      can_shuffle: true,
      shuffle_lock_reason: null,
    },
  ],
  student_answers: {},
  score_correct: 0,
  score_total: 1,
  workflow_status: 'assigned',
  due_at: '2026-12-22T10:00:00Z',
  created_at: '2026-12-20T01:00:00Z',
  ...overrides,
});

// 1. Unassigned item -> filterBucket 'unassigned'
{
  const res = getErrorInterventionStatus(makeErr(), {}, [], [], [], NOW_MS);
  assert.equal(res.status, 'new');
  assert.equal(res.filterBucket, 'unassigned');
  assert.equal(res.workflowStatus, 'new');
}

// 2. Pending targeted redo -> 'pending', metadata populated, not overdue
{
  const res = getErrorInterventionStatus(makeErr(), {}, [], [], [makeTargeted()], NOW_MS);
  assert.equal(res.status, 'assigned');
  assert.equal(res.filterBucket, 'pending');
  assert.equal(res.taskId, 'tr-1');
  assert.equal(res.taskKind, 'targeted_redo');
  assert.equal(res.isOverdue, false);
  assert.ok(res.badgeLabel.includes('Đang chờ HS'));
}

// 3. Overdue pending targeted redo -> flagged overdue
{
  const overdueTask = makeTargeted({ due_at: '2026-12-19T00:00:00Z' });
  const res = getErrorInterventionStatus(makeErr(), {}, [], [], [overdueTask], NOW_MS);
  assert.equal(res.filterBucket, 'pending');
  assert.equal(res.isOverdue, true);
  assert.ok(res.badgeLabel.includes('Quá hạn'));
}

// 4. In-progress targeted redo -> 'pending' with in_progress label
{
  const res = getErrorInterventionStatus(
    makeErr(),
    {},
    [],
    [],
    [makeTargeted({ workflow_status: 'in_progress' })],
    NOW_MS
  );
  assert.equal(res.filterBucket, 'pending');
  assert.equal(res.workflowStatus, 'in_progress');
  assert.ok(res.badgeLabel.includes('đang làm lại'));
}

// 5. Completed targeted redo (error not yet mastered) -> 'completed' with score
{
  const res = getErrorInterventionStatus(
    makeErr(),
    {},
    [],
    [],
    [
      makeTargeted({
        workflow_status: 'completed',
        score_correct: 1,
        score_total: 1,
        completed_at: '2026-12-20T02:00:00Z',
      }),
    ],
    NOW_MS
  );
  assert.equal(res.filterBucket, 'completed');
  assert.equal(res.scoreCorrect, 1);
  assert.equal(res.scoreTotal, 1);
  assert.ok(res.badgeLabel.includes('1/1'));
}

// 6. Pending wins over completed when error was re-assigned
{
  const oldDone = makeTargeted({
    id: 'tr-old',
    workflow_status: 'completed',
    created_at: '2026-12-18T00:00:00Z',
  });
  const newPending = makeTargeted({
    id: 'tr-new',
    workflow_status: 'assigned',
    created_at: '2026-12-20T01:00:00Z',
  });
  const res = getErrorInterventionStatus(makeErr(), {}, [], [], [oldDone, newPending], NOW_MS);
  assert.equal(res.filterBucket, 'pending');
  assert.equal(res.taskId, 'tr-new');
}

// 7. Pending Listening Redo -> 'pending'
{
  const lr = {
    task: {
      id: 'lr-1',
      student_id: 'stu-1',
      title: 'Làm lại Nghe yếu',
      track: 'toeic',
      max_hint_ratio: 0.3,
      items: [{ question_id: 'q-1' }],
      workflow_status: 'assigned',
      created_at: '2026-12-20T01:00:00Z',
    },
    submission: null,
  } as unknown as ListeningRedoWithSubmission;
  const res = getErrorInterventionStatus(makeErr(), {}, [], [lr], [], NOW_MS);
  assert.equal(res.filterBucket, 'pending');
  assert.equal(res.taskId, 'lr-1');
  assert.equal(res.taskKind, 'listening_redo');
}

// 8. Mastered -> 'completed'
{
  const res = getErrorInterventionStatus(makeErr({ status: 'mastered' }), {}, [], [], [], NOW_MS);
  assert.equal(res.status, 'mastered');
  assert.equal(res.filterBucket, 'completed');
}

// 9. Source guards for TeacherErrorBankTab + errorRedoService
{
  const tabSrc = [
    'TeacherErrorBankTab.tsx',
    'error-bank/ErrorQuestionFilters.tsx',
    'error-bank/RevokeRedoDialog.tsx',
  ].map(file => fs.readFileSync(path.join(process.cwd(), 'src/components/teacher', file), 'utf8')).join('\n');
  assert.ok(tabSrc.includes('Phiếu làm lại đang theo dõi'));
  assert.ok(tabSrc.includes('Chọn câu chưa giao'));
  assert.ok(tabSrc.includes('Bỏ câu đang chờ'));
  assert.ok(tabSrc.includes('flashJustAssigned'));
  assert.ok(tabSrc.includes('errorRedoService.deleteTask'));
  assert.ok(tabSrc.includes('listeningRedoService.deleteTask'));

  const svcSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/services/modules/errorRedoService.ts'),
    'utf8'
  );
  assert.ok(svcSrc.includes('async deleteTask('));
}

console.log('✓ errorRedoTracking.test.ts: All redo status, bucket, metadata, sorting & revoke checks passed!');
