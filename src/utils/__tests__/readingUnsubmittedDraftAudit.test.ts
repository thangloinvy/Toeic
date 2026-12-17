import assert from 'node:assert/strict';
import type { ReadingActivityRecord, ReadingSubmissionRecord } from '../../types';
import { auditReadingSubmissionPendingParts } from '../pendingGradingAuditor';

console.log('Running readingUnsubmittedDraftAudit.test.ts...');

const acts = [
  { id: 'act-b', section_id: 'sec', activity_type: 'multiple_choice', sort_order: 1, title: 'B' },
  { id: 'act-d', section_id: 'sec', activity_type: 'short_answer', sort_order: 2, title: 'D' },
] as unknown as ReadingActivityRecord[];

const base = {
  answers: { 'act-b': { '1': 'a', '2': 'a' } },
  grading_status: 'pending_review',
  manual_evaluations: {},
  teacher_feedback: null,
  teacher_item_notes: {},
  reviewed_at: null,
  teacher_reviewed_at: null,
} as unknown as ReadingSubmissionRecord;

// 1. Draft never submitted (real case: Quân · READING: New friends) → not teacher work
{
  const audit = auditReadingSubmissionPendingParts(
    { ...base, status: 'in_progress', submitted_at: null } as ReadingSubmissionRecord,
    acts
  );
  assert.equal(audit.state, 'not_submitted');
  assert.equal(audit.isPending, false);
}

// 2. Same answers but submitted → teacher still needs to review the new section
{
  const audit = auditReadingSubmissionPendingParts(
    { ...base, status: 'submitted', submitted_at: '2026-12-16T08:52:40Z', grading_status: 'auto_graded' } as ReadingSubmissionRecord,
    acts
  );
  assert.notEqual(audit.state, 'not_submitted');
  assert.equal(audit.isPending, true);
}

// 3. Previously submitted then reopened (submitted_at kept) → not hidden
{
  const audit = auditReadingSubmissionPendingParts(
    { ...base, status: 'in_progress', submitted_at: '2026-12-15T08:00:00Z', grading_status: 'auto_graded' } as ReadingSubmissionRecord,
    acts
  );
  assert.notEqual(audit.state, 'not_submitted');
}

console.log('✓ readingUnsubmittedDraftAudit tests passed');
