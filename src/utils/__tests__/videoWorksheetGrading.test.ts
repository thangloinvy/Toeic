import assert from 'node:assert/strict';
import {
  buildPersistableGradeMap,
  computeSubmissionGradingSummary,
  countAnswerKeyStats,
  matchVideoMcqAnswer,
  parseBulkVideoAnswerKeys,
} from '../videoWorksheetGrading';
import { loadDemoSnapshot, saveDemoSnapshot } from '../../services/demoStore';
import { isLiveSupabaseMode } from '../../services/supabaseClient';
import { videoWorksheetService } from '../../services/modules/videoWorksheetService';

// Setup minimal window.localStorage shim for Node tests
const store = new Map<string, string>();
const storageShim = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    store.set(k, String(v));
  },
  removeItem: (k: string) => {
    store.delete(k);
  },
  clear: () => {
    store.clear();
  },
};
Object.defineProperty(globalThis, 'localStorage', { value: storageShim, configurable: true });
Object.defineProperty(globalThis, 'window', {
  value: { localStorage: storageShim },
  configurable: true,
});

// 1. MCQ Answer Matching
assert.equal(matchVideoMcqAnswer('(A)', 'A'), true);
assert.equal(matchVideoMcqAnswer('A.', 'a'), true);
assert.equal(matchVideoMcqAnswer('a) Increased budget', 'A'), true);
assert.equal(matchVideoMcqAnswer('B - Increased budget', 'B'), true);
assert.equal(matchVideoMcqAnswer('A lot of people', 'A'), false);
assert.equal(matchVideoMcqAnswer('T', 'True'), true);
assert.equal(matchVideoMcqAnswer('false.', 'F'), true);
assert.equal(matchVideoMcqAnswer('NG', 'Not Given'), true);
assert.equal(matchVideoMcqAnswer('C', 'A|C'), true);
assert.equal(matchVideoMcqAnswer('D', 'A|C'), false);
assert.equal(matchVideoMcqAnswer('photosynthesis', 'Photosynthesis.'), true);
assert.equal(matchVideoMcqAnswer('', 'A'), false);

// 2. Bulk Answer Key Parser
const bulkMixed = parseBulkVideoAnswerKeys(
  [
    '1. A',
    '2) True',
    '3. [Tự luận] Người nói giải thích chi phí chăm sóc sức khỏe tăng nhanh.',
    '4: B | C',
    '5. Because healthcare costs doubled over a decade.',
    '99. D',
  ].join('\n'),
  5
);
assert.deepEqual(bulkMixed['0'], { kind: 'mcq', correct_answer: 'A' });
assert.deepEqual(bulkMixed['1'], { kind: 'mcq', correct_answer: 'True' });
assert.deepEqual(bulkMixed['2'], {
  kind: 'open',
  correct_answer: 'Người nói giải thích chi phí chăm sóc sức khỏe tăng nhanh.',
});
assert.deepEqual(bulkMixed['3'], { kind: 'mcq', correct_answer: 'B | C' });
assert.deepEqual(bulkMixed['4'], {
  kind: 'open',
  correct_answer: 'Because healthcare costs doubled over a decade.',
});
assert.equal(bulkMixed['98'], undefined);

const inlineParsed = parseBulkVideoAnswerKeys('1. A 2. B 3. True 4. False', 4);
assert.deepEqual(inlineParsed['0'], { kind: 'mcq', correct_answer: 'A' });
assert.deepEqual(inlineParsed['1'], { kind: 'mcq', correct_answer: 'B' });
assert.deepEqual(inlineParsed['2'], { kind: 'mcq', correct_answer: 'True' });
assert.deepEqual(inlineParsed['3'], { kind: 'mcq', correct_answer: 'False' });

assert.deepEqual(countAnswerKeyStats(bulkMixed), {
  total: 5,
  mcqCount: 3,
  openCount: 2,
});

// 3. Summary computation: MCQ auto-graded, open NEVER auto-graded even with reference answer
const summary1 = computeSubmissionGradingSummary({
  questionCount: 4,
  answers: ['(A) option', 'F', 'My own explanation', 'Hidden ignored'],
  hiddenIndexes: [3],
  answerKeys: {
    '0': { kind: 'mcq', correct_answer: 'A' },
    '1': { kind: 'mcq', correct_answer: 'True' },
    '2': { kind: 'open', correct_answer: 'Reference explanation' },
    '3': { kind: 'open', correct_answer: 'Also reference' },
  },
  savedGrades: {},
});
assert.equal(summary1.mcqTotal, 2);
assert.equal(summary1.mcqCorrect, 1);
assert.equal(summary1.mcqIncorrect, 1);
assert.equal(summary1.openTotal, 1);
assert.equal(summary1.openPending, 1);
assert.equal(summary1.openGraded, 0);
assert.equal(summary1.canConfirm, false);
assert.equal(summary1.items[0].status, 'correct');
assert.equal(summary1.items[0].source, 'auto');
assert.equal(summary1.items[1].status, 'incorrect');
assert.equal(summary1.items[2].status, 'pending');
assert.equal(summary1.items[2].source, 'teacher');

// Once teacher grades open question #2 (and #3 is hidden), confirmation unlocks
const summary2 = computeSubmissionGradingSummary({
  questionCount: 4,
  answers: ['(A) option', 'F', 'My own explanation', ''],
  hiddenIndexes: [3],
  answerKeys: {
    '0': { kind: 'mcq', correct_answer: 'A' },
    '1': { kind: 'mcq', correct_answer: 'True' },
    '2': { kind: 'open', correct_answer: 'Reference explanation' },
  },
  savedGrades: {
    '1': { status: 'partial', source: 'teacher', note: 'Gần đúng' },
    '2': { status: 'correct', source: 'teacher', note: 'Ý chính rất rõ' },
  },
});
assert.equal(summary2.items[1].status, 'partial');
assert.equal(summary2.items[1].source, 'teacher');
assert.equal(summary2.items[2].status, 'correct');
assert.equal(summary2.openPending, 0);
assert.equal(summary2.openGraded, 1);
assert.equal(summary2.canConfirm, true);

const persistable = buildPersistableGradeMap(summary2);
assert.deepEqual(persistable['0'], { status: 'correct', source: 'auto' });
assert.deepEqual(persistable['1'], { status: 'partial', source: 'teacher', note: 'Gần đúng' });
assert.deepEqual(persistable['2'], { status: 'correct', source: 'teacher', note: 'Ý chính rất rõ' });
assert.equal(persistable['3'], undefined);

// 4. Demo Service end-to-end verification (answer-key isolation + confirmation guard)
if (!isLiveSupabaseMode()) {
  const snapshot = loadDemoSnapshot();
  const activeClass = (snapshot.classes ?? []).find((c) => !c.is_archived);
  assert.ok(activeClass, 'Expected active demo class');
  snapshot.classMembers ??= [];
  const member = snapshot.classMembers.find((m) => m.class_id === activeClass.id);
  const studentId = member?.student_id ?? snapshot.students[0].id;
  if (!member) {
    snapshot.classMembers.push({
      id: 'cm-vw-test',
      class_id: activeClass.id,
      student_id: studentId,
      joined_at: new Date().toISOString(),
    });
    saveDemoSnapshot(snapshot);
  }

  const createKey = '11111111-1111-4111-8111-111111111111';
  const savedAssignment = await videoWorksheetService.saveTeacher({
    create_key: createKey,
    class_id: activeClass.id,
    title: 'Money Video Quick Grade Test',
    instructions: '1. Pick answer [[answer]]\n2. Explain why [[answer]]',
    video_url: null,
    questions: ['Pick answer', 'Explain why'],
    status: 'published',
  });

  await videoWorksheetService.saveTeacherAnswerKeys(savedAssignment.id, {
    '0': { kind: 'mcq', correct_answer: 'B' },
    '1': { kind: 'open', correct_answer: 'Because healthcare costs rose sharply.' },
  });

  // Student opens worksheet (not yet submitted) -> getStudentSubmissionGrading MUST return null
  await videoWorksheetService.getStudent(studentId, savedAssignment.id);
  const beforeSubmit = await videoWorksheetService.getStudentSubmissionGrading(
    studentId,
    savedAssignment.id
  );
  assert.equal(beforeSubmit, null, 'Unsubmitted learner must NEVER receive answer keys');

  // Student submits: MCQ wrong/right works immediately; open stays pending without reference_answer leak
  const sub = await videoWorksheetService.submitStudent(
    studentId,
    savedAssignment.id,
    ['(B) Cost increased', 'My custom essay answer'],
    1
  );
  const afterSubmit = await videoWorksheetService.getStudentSubmissionGrading(
    studentId,
    savedAssignment.id
  );
  assert.ok(afterSubmit);
  assert.equal(afterSubmit.confirmed_at, null);
  assert.equal(afterSubmit.items['0'].status, 'correct');
  assert.equal(afterSubmit.items['0'].source, 'auto');
  assert.equal(afterSubmit.items['0'].correct_answer, 'B');
  assert.equal(afterSubmit.items['1'].status, 'pending');
  assert.equal(afterSubmit.items['1'].reference_answer, undefined, 'Open reference answer must stay hidden before confirmation');

  // Attempting auto-grade on open question MUST reject
  await assert.rejects(
    () =>
      videoWorksheetService.saveTeacherSubmissionGrading(
        sub.id,
        {
          '0': { status: 'correct', source: 'auto' },
          '1': { status: 'correct', source: 'auto' },
        },
        false
      ),
    /tự luận/
  );

  // Attempting confirm while open question is pending MUST reject
  await assert.rejects(
    () =>
      videoWorksheetService.saveTeacherSubmissionGrading(
        sub.id,
        {
          '0': { status: 'correct', source: 'auto' },
          '1': { status: 'pending', source: 'teacher' },
        },
        true
      ),
    /chấm và xác nhận/
  );

  // Teacher grades open question explicitly and confirms
  const confirmed = await videoWorksheetService.saveTeacherSubmissionGrading(
    sub.id,
    {
      '0': { status: 'correct', source: 'auto' },
      '1': { status: 'partial', source: 'teacher', note: 'Đủ ý chính, thêm số liệu nhé.' },
    },
    true,
    'Làm tốt câu trắc nghiệm, phần tự luận cần thêm dẫn chứng.'
  );
  assert.ok(confirmed.confirmed_at);
  assert.equal(confirmed.feedback, 'Làm tốt câu trắc nghiệm, phần tự luận cần thêm dẫn chứng.');

  const afterConfirm = await videoWorksheetService.getStudentSubmissionGrading(
    studentId,
    savedAssignment.id
  );
  assert.ok(afterConfirm?.confirmed_at);
  assert.equal(afterConfirm?.items['1'].status, 'partial');
  assert.equal(afterConfirm?.items['1'].note, 'Đủ ý chính, thêm số liệu nhé.');
  assert.equal(
    afterConfirm?.items['1'].reference_answer,
    'Because healthcare costs rose sharply.'
  );
}

console.log('PASS videoWorksheetGrading: MCQ matching, bulk parser, open-question confirmation guard & post-submit isolation');
