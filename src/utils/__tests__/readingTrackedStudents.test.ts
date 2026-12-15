import assert from 'node:assert/strict';
import { selectTrackedReadingStudents } from '../readingProgressHelper';

interface TestStudent {
  id: string;
  name: string;
  is_test_student?: boolean;
}

const allStudents: TestStudent[] = [
  { id: 'huy', name: 'Huy' },
  { id: 'phuc', name: 'Phúc' },
  { id: 'ngoc', name: 'Ngọc' },
  { id: 'minh', name: 'Minh' },
  { id: 'test-qa', name: 'Test QA', is_test_student: true },
];

// 1. Explicit assignment returns ONLY assigned students even when other students exist
const caseAssignedOnly = selectTrackedReadingStudents({
  students: allStudents,
  allStudents,
  book: { id: 'book-1', assigned_student_ids: ['huy'] },
  submissions: [
    { book_id: 'book-1', student_id: 'test-qa' },
    { book_id: 'book-1', student_id: 'phuc' },
  ],
});
assert.deepEqual(
  caseAssignedOnly.trackedStudents.map((s) => s.id),
  ['huy']
);
assert.equal(caseAssignedOnly.hasExplicitAssignment, true);
assert.equal(caseAssignedOnly.totalAssignedCount, 1);
assert.equal(caseAssignedOnly.legacySubmittedOnlyIds.size, 0);

// 2. Empty assigned_student_ids + no submissions returns [] (NEVER dumps all students)
const caseUnassignedEmpty = selectTrackedReadingStudents({
  students: allStudents,
  allStudents,
  book: { id: 'book-new', assigned_student_ids: [] },
  submissions: [{ book_id: 'other-book', student_id: 'phuc' }],
});
assert.deepEqual(caseUnassignedEmpty.trackedStudents, []);
assert.equal(caseUnassignedEmpty.hasExplicitAssignment, false);
assert.equal(caseUnassignedEmpty.totalAssignedCount, 0);
assert.equal(caseUnassignedEmpty.legacySubmittedOnlyIds.size, 0);

// 3. Empty assigned_student_ids with real + test student submissions keeps ONLY legacy real students
const caseLegacy = selectTrackedReadingStudents({
  students: allStudents,
  allStudents,
  book: { id: 'book-legacy', assigned_student_ids: [] },
  submissions: [
    { book_id: 'book-legacy', student_id: 'huy' },
    { book_id: 'book-legacy', student_id: 'test-qa' },
  ],
});
assert.deepEqual(
  caseLegacy.trackedStudents.map((s) => s.id),
  ['huy']
);
assert.equal(caseLegacy.hasExplicitAssignment, false);
assert.equal(caseLegacy.legacySubmittedOnlyIds.has('huy'), true);
assert.equal(caseLegacy.legacySubmittedOnlyIds.has('test-qa'), false);

// 4. Class/track filter hides assigned students outside filter while preserving totalAssignedCount
const filteredPool = allStudents.filter((s) => s.id === 'phuc' || s.id === 'ngoc');
const caseFilteredOut = selectTrackedReadingStudents({
  students: filteredPool,
  allStudents,
  book: { id: 'book-1', assigned_student_ids: ['huy'] },
  submissions: [],
});
assert.deepEqual(caseFilteredOut.trackedStudents, []);
assert.equal(caseFilteredOut.hasExplicitAssignment, true);
assert.equal(caseFilteredOut.totalAssignedCount, 1);

// 5. Explicit assignment to test student includes test student (author intended QA tracking)
const caseAssignedTest = selectTrackedReadingStudents({
  students: allStudents,
  allStudents,
  book: { id: 'book-qa', assigned_student_ids: ['huy', 'test-qa'] },
  submissions: [],
});
assert.deepEqual(
  caseAssignedTest.trackedStudents.map((s) => s.id),
  ['huy', 'test-qa']
);

console.log('PASS readingTrackedStudents: assigned-only filtering, legacy real-student fallback & filter isolation');
