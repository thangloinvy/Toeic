import {
  extractReadingFeedbackPreview,
  feedbackReceiptService,
} from '../../services/modules/feedbackReceiptService';

const assert = {
  ok(cond: unknown, msg = 'Assertion failed') {
    if (!cond) throw new Error(msg);
  },
  equal<T>(actual: T, expected: T, msg?: string) {
    if (actual !== expected) {
      throw new Error(
        msg ?? `Expected ${String(expected)}, got ${String(actual)}`
      );
    }
  },
};

async function main() {
  // 1. extractReadingFeedbackPreview: prioritizes overall feedback, then plain item notes, then JSON item notes, ignores __meta
  assert.equal(
    extractReadingFeedbackPreview(
      'Tuyệt vời! Con chú ý thêm thì quá khứ đơn ở câu 2.',
      { 'ra-1': 'Note phụ' }
    ),
    'Tuyệt vời!'
  );

  assert.equal(
    extractReadingFeedbackPreview(null, {
      __meta_workflow: { redo_required: false },
      __reading_section_reviewed_at: '2026-12-04T11:00:00.000Z',
      'ra-ellis-01-2': 'Huy diễn đạt ý khá tốt ở Exercise 2!',
    }),
    'Huy diễn đạt ý khá tốt ở Exercise 2!'
  );

  assert.equal(
    extractReadingFeedbackPreview('', {
      __q__ra1__1: JSON.stringify({
        comment: 'Cẩn thận chia động từ số nhiều.',
        corrected_sentence: 'They were excited.',
      }),
    }),
    'Cẩn thận chia động từ số nhiều.'
  );

  // 2. Notification upsert, reset on re-grade, mark seen, and 2-way acknowledgement
  feedbackReceiptService.clearDemoStoreForTests();

  const created = await feedbackReceiptService.notifyStudentOfTeacherFeedback({
    studentId: 'stu-02',
    moduleType: 'reading',
    sourceId: 'rsub-demo-huy-01',
    containerId: 'rb-ellis-island',
    sectionKey: 'rs-ellis-01',
    title: 'Ellis Island · Think Ahead',
    summaryPreview: 'Huy diễn đạt ý khá tốt ở Exercise 2!',
    requiresRedo: false,
  });

  assert.ok(created && created.seen_at === null, 'Initial notification must be unseen');
  assert.equal(created?.title, 'Ellis Island · Think Ahead');

  const list1 = await feedbackReceiptService.fetchStudentFeedbackNotifications('stu-02');
  assert.equal(list1.length, 1);
  assert.equal(list1[0].seen_at ?? null, null);

  // Mark as seen
  const seen = await feedbackReceiptService.markFeedbackAsSeen(
    'stu-02',
    'reading',
    'rsub-demo-huy-01'
  );
  assert.ok(seen && typeof seen.seen_at === 'string', 'markFeedbackAsSeen must stamp seen_at');
  const firstSeenAt = seen!.seen_at;

  // Acknowledge: understood
  const understood = await feedbackReceiptService.acknowledgeFeedback(
    'stu-02',
    'reading',
    'rsub-demo-huy-01',
    'understood'
  );
  assert.equal(understood?.student_reaction, 'understood');
  assert.equal(understood?.seen_at, firstSeenAt, 'Original seen_at should be preserved');

  // Acknowledge: has_question with followup note
  const asked = await feedbackReceiptService.acknowledgeFeedback(
    'stu-02',
    'reading',
    'rsub-demo-huy-01',
    'has_question',
    'Thầy ơi câu 3 dùng quá khứ hay hiện tại ạ?'
  );
  assert.equal(asked?.student_reaction, 'has_question');
  assert.equal(asked?.student_followup_note, 'Thầy ơi câu 3 dùng quá khứ hay hiện tại ạ?');
  assert.equal(asked?.teacher_seen_followup_at ?? null, null);

  // Teacher marks follow-up seen
  const teacherAck = await feedbackReceiptService.markTeacherSeenFollowup(asked!.id);
  assert.ok(Boolean(teacherAck?.teacher_seen_followup_at));

  // Re-grading MUST reset seen_at, reaction, and followup note to notify student again!
  const regraded = await feedbackReceiptService.notifyStudentOfTeacherFeedback({
    studentId: 'stu-02',
    moduleType: 'reading',
    sourceId: 'rsub-demo-huy-01',
    containerId: 'rb-ellis-island',
    sectionKey: 'rs-ellis-01',
    title: 'Ellis Island · Think Ahead',
    summaryPreview: 'Thầy đã sửa bổ sung Exercise 3 cho em rồi nhé!',
    requiresRedo: true,
  });
  assert.equal(regraded?.seen_at ?? null, null, 'Re-grading must reset seen_at to null');
  assert.equal(regraded?.student_reaction ?? null, null, 'Re-grading must reset student_reaction');
  assert.equal(regraded?.requires_redo, true);

  console.log('✅ All feedbackReceiptService unit tests passed!');
}

main().catch((err) => {
  console.error(err);
  throw err;
});
