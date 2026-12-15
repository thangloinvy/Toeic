import assert from 'node:assert/strict';
import { INITIAL_DEMO_SNAPSHOT } from '../../data/demoSeed';
import { getWorksheetRoster, canAccessDemoWorksheet, canConvertToWorksheet, resolveWorksheetPassage } from '../classWorksheet';
import { buildUnifiedStudentTasks } from '../studentUnifiedTasks';

const snap = structuredClone(INITIAL_DEMO_SNAPSHOT);
const source = snap.readingBooks![0];
const classId = 'cls-toeic-600';
const roster = getWorksheetRoster(snap, classId);
assert.deepEqual(roster.map(s => s.id).sort(), ['stu-01', 'stu-02']);
assert.equal(canConvertToWorksheet(source, roster), true);
assert.equal(canConvertToWorksheet(source, [...roster].reverse()), true);
assert.equal(canConvertToWorksheet(source, getWorksheetRoster(snap, 'cls-phuc-ngoc')), false);
assert.equal(canConvertToWorksheet(source, []), false);
assert.equal(canConvertToWorksheet({ ...source, assigned_student_ids: [] }, roster), false);
assert.equal(canConvertToWorksheet({ ...source, assigned_student_ids: ['stu-01', 'stu-01'] }, roster), false);
const book = { ...source, status: 'published' as const, worksheet_class_id: classId };
assert.equal(canConvertToWorksheet(book, roster), false);
assert.equal(canAccessDemoWorksheet(snap, book, 'stu-01'), true);
assert.equal(canAccessDemoWorksheet(snap, book, 'stu-03'), false);
assert.equal(canAccessDemoWorksheet(snap, { ...book, status: 'draft' }, 'stu-01'), false);
snap.classMembers = snap.classMembers!.filter(m => m.student_id !== 'stu-01');
assert.equal(canAccessDemoWorksheet(snap, book, 'stu-01'), false);

const summary = buildUnifiedStudentTasks({
  assignments: [], writingTasks: [], structureClinics: [], speakingTasks: [], speedTasks: [], speedAttempts: [],
  readingBooks: [book, { ...source, id: 'legacy' }].map(b => ({
    book: b, total_sections: 2, completed_sections: 0, reviewed_sections: 0, in_progress_sections: 0,
    section_progress: [],
  })),
});
const worksheet = summary.tasks.find(t => t.kind === 'worksheet');
assert.equal(worksheet?.targetId, book.id);
assert.equal(worksheet?.actionLabel, 'Mở phiếu bài tập');
assert.equal(worksheet?.track, 'communication');
assert.equal(summary.tasks.filter(t => t.kind === 'reading').length, 1);
assert.equal(summary.tasks.find(t => t.kind === 'reading')?.targetId, 'legacy');

const mc = (passage: string) => ({ activity_type: 'multiple_choice' as const, payload: { passage, items: [] } });
const text = 'Article\n\nExactly as typed.';
const cloze = { activity_type: 'fill_word_bank' as const, payload: {
  variant: 'cloze_passage' as const, reusable: false, passage: 'I {{1}} my hair.', word_bank: ['dry'],
} };
const box = { activity_type: 'short_answer' as const, payload: {
  reading_box: { title: 'Article', text: 'Exactly as typed.' }, questions: [],
} };
assert.equal(resolveWorksheetPassage('', [cloze]), undefined);
assert.equal(resolveWorksheetPassage('', [mc('Find {{1}}.')]), undefined);
assert.equal(resolveWorksheetPassage('', [mc(text), mc(''), mc(text)]), text);
assert.equal(resolveWorksheetPassage('', [mc(text), mc('Different')]), undefined);
assert.equal(resolveWorksheetPassage('Native article', [mc(text)]), undefined);
assert.equal(resolveWorksheetPassage(null, [box]), text);
assert.equal(resolveWorksheetPassage(null, [mc('Different'), box]), undefined);
assert.equal(resolveWorksheetPassage('', [{ ...box, payload: {
  ...box.payload, reading_box: { text: '![illustration](test.png)' },
} }]), undefined);
