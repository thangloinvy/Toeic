import assert from 'node:assert/strict';
import {
  formatReadingAdvanceSummary,
  resolveReadingGradingStatus,
} from '../../components/teacher/reading/readingGradingStatus';
import {
  validateAllManualScores,
  validateManualScoreEntry,
} from '../../components/teacher/reading/readingInlineCorrection';

console.log('Running readingGradingStatus.test.ts...');

// 1. All 7 canonical lifecycle states
{
  // ungraded
  const s1 = resolveReadingGradingStatus({
    submission: {
      status: 'submitted',
      grading_status: 'pending_review',
      reviewed_at: null,
      teacher_reviewed_at: null,
    },
    ungradedOpenCount: 2,
    gradedOpenCount: 0,
    isDirtyDraft: false,
    isLocalDraftSaved: false,
    isRedoPending: false,
    isResubmitted: false,
    savingReview: false,
  });
  // pending_review with 0 graded open still shows draft_saved; use auto_graded for pure ungraded
  assert.equal(s1.state, 'draft_saved');
  const pureUngraded = resolveReadingGradingStatus({
    submission: {
      status: 'submitted',
      grading_status: 'auto_graded',
      reviewed_at: null,
      teacher_reviewed_at: null,
    },
    ungradedOpenCount: 2,
    gradedOpenCount: 0,
    isDirtyDraft: false,
    isLocalDraftSaved: false,
    isRedoPending: false,
    isResubmitted: false,
    savingReview: false,
  });
  assert.equal(pureUngraded.state, 'ungraded');
  assert.equal(pureUngraded.label, 'Chưa chấm');

  // in_progress (saving or dirty without local save yet)
  const inProg = resolveReadingGradingStatus({
    submission: {
      status: 'submitted',
      grading_status: 'pending_review',
      reviewed_at: null,
      teacher_reviewed_at: null,
    },
    ungradedOpenCount: 1,
    gradedOpenCount: 1,
    isDirtyDraft: true,
    isLocalDraftSaved: false,
    isRedoPending: false,
    isResubmitted: false,
    savingReview: false,
  });
  assert.equal(inProg.state, 'in_progress');
  assert.equal(inProg.label, 'Đang chấm');
  assert.ok(inProg.detail.includes('Bản nháp mới · Chưa gửi'));

  // draft_saved when editing a PREVIOUSLY PUBLISHED submission — NEVER says "Đã trả bài"
  const draftOverPublished = resolveReadingGradingStatus({
    submission: {
      status: 'reviewed',
      grading_status: 'teacher_graded',
      reviewed_at: '2026-12-20T10:00:00Z',
      teacher_reviewed_at: '2026-12-20T10:00:00Z',
    },
    ungradedOpenCount: 0,
    gradedOpenCount: 2,
    isDirtyDraft: true,
    isLocalDraftSaved: true,
    isRedoPending: false,
    isResubmitted: false,
    savingReview: false,
  });
  assert.equal(draftOverPublished.state, 'draft_saved');
  assert.equal(draftOverPublished.label, 'Đã lưu nháp');
  assert.ok(draftOverPublished.detail.includes('Bản nháp mới · Chưa gửi'));
  assert.ok(draftOverPublished.priorPublishedLabel?.includes('Đã gửi lần trước'));

  // ready_to_publish
  const ready = resolveReadingGradingStatus({
    submission: {
      status: 'submitted',
      grading_status: 'pending_review',
      reviewed_at: null,
      teacher_reviewed_at: null,
    },
    ungradedOpenCount: 0,
    gradedOpenCount: 2,
    isDirtyDraft: false,
    isLocalDraftSaved: false,
    isRedoPending: false,
    isResubmitted: false,
    savingReview: false,
  });
  assert.equal(ready.state, 'ready_to_publish');
  assert.equal(ready.label, 'Sẵn sàng trả bài');

  // published
  const pub = resolveReadingGradingStatus({
    submission: {
      status: 'reviewed',
      grading_status: 'teacher_graded',
      reviewed_at: '2026-12-20T10:00:00Z',
      teacher_reviewed_at: '2026-12-20T10:00:00Z',
    },
    ungradedOpenCount: 0,
    gradedOpenCount: 2,
    isDirtyDraft: false,
    isLocalDraftSaved: false,
    isRedoPending: false,
    isResubmitted: false,
    savingReview: false,
  });
  assert.equal(pub.state, 'published');
  assert.equal(pub.label, 'Đã trả bài');

  // redo_requested
  const redo = resolveReadingGradingStatus({
    submission: {
      status: 'reviewed',
      grading_status: 'teacher_graded',
      reviewed_at: '2026-12-20T10:00:00Z',
      teacher_reviewed_at: '2026-12-20T10:00:00Z',
    },
    ungradedOpenCount: 0,
    gradedOpenCount: 2,
    isDirtyDraft: false,
    isLocalDraftSaved: false,
    isRedoPending: true,
    isResubmitted: false,
    savingReview: false,
  });
  assert.equal(redo.state, 'redo_requested');
  assert.equal(redo.label, 'Yêu cầu sửa lại');

  // publish_failed
  const fail = resolveReadingGradingStatus({
    submission: {
      status: 'reviewed',
      grading_status: 'teacher_graded',
      reviewed_at: '2026-12-20T10:00:00Z',
      teacher_reviewed_at: '2026-12-20T10:00:00Z',
    },
    ungradedOpenCount: 0,
    gradedOpenCount: 2,
    isDirtyDraft: true,
    isLocalDraftSaved: true,
    isRedoPending: false,
    isResubmitted: false,
    savingReview: false,
    saveErrorMessage: 'Lỗi mạng',
  });
  assert.equal(fail.state, 'publish_failed');
  assert.equal(fail.label, 'Gửi thất bại');
}

// 2. Manual score validation
{
  // 12/10 invalid when bonus off
  const v1 = validateManualScoreEntry({ score: 12, max_score: 10 });
  assert.equal(v1.valid, false);
  assert.ok(v1.error?.includes('12'));
  assert.ok(v1.error?.includes('10'));

  // 12 with null max_score uses default 10 and is invalid
  const v2 = validateManualScoreEntry({ score: 12, max_score: null });
  assert.equal(v2.valid, false);
  assert.equal(v2.effectiveMax, 10);

  // 12/10 allowed when bonus mode is enabled
  const v3 = validateManualScoreEntry({ score: 12, max_score: 10 }, { allowBonus: true });
  assert.equal(v3.valid, true);

  // negative invalid
  assert.equal(validateManualScoreEntry({ score: -1, max_score: 10 }).valid, false);

  // non-positive max invalid
  assert.equal(validateManualScoreEntry({ score: 5, max_score: 0 }).valid, false);

  // 8/10 valid
  assert.equal(validateManualScoreEntry({ score: 8, max_score: 10 }).valid, true);

  const all = validateAllManualScores(
    { a: { score: 8, max_score: 10 }, b: { score: 12, max_score: 10 } },
    { b: false }
  );
  assert.equal(all.a.valid, true);
  assert.equal(all.b.valid, false);
}

// 3. Advance summary formatting
{
  assert.equal(
    formatReadingAdvanceSummary({ a: { score: 8, max_score: 10 } }, false),
    '8/10 · Đã trả bài'
  );
  assert.equal(formatReadingAdvanceSummary({}, true), 'Yêu cầu sửa lại');
}

console.log('ALL readingGradingStatus TESTS PASSED!');
