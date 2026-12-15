import type { ReadingActivityRecord } from '../../types/reading';
import { extractQuestionLabelsFromActivities } from '../evidenceHighlightHelper';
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

// Match the worksheet's printed labels, not the activity's position in a section.
function labelActivity(title: string, activity_type: ReadingActivityRecord['activity_type'], payload: ReadingActivityRecord['payload']): ReadingActivityRecord {
  return { id: 'opaque-' + title, title, section_id: 'sec', sort_order: 1, instruction: '',
    activity_type, grading_mode: 'auto', payload, answer_key: null };
}
const labels = (letter: string, count: number) => Array.from({ length: count }, (_, index) => letter + (index + 1));
const mkItems = (count: number) => Array.from({ length: count }, (_, index) => ({ id: String(index + 1), text: 'Statement' }));
const structured = [
  labelActivity('B · Read the article', 'multiple_choice', { items: labels('B', 2).map(id => ({ id, prompt: 'Choose', options: [] })) }),
  labelActivity('C Choose the things', 'multi_select', { items: mkItems(7) }),
  labelActivity('D — Complete the sentences', 'short_answer', { questions: mkItems(10).map(x => ({ id: x.id, prompt: 'Write' })) }),
  labelActivity('E', 'true_false', { items: mkItems(5) }),
];
const beforeEvidenceLabels = structuredClone(structured);
assert.deepEqual(extractQuestionLabelsFromActivities(structured, true), [
  ...labels('B', 2), ...labels('C', 7), ...labels('D', 10), ...labels('E', 5),
]);
assert.deepEqual(structured, beforeEvidenceLabels);
assert.deepEqual(extractQuestionLabelsFromActivities(structured).slice(0, 3), ['HĐ1 · Câu 1', 'HĐ1 · Câu 2', 'HĐ2 · Câu 1']);
assert.deepEqual(extractQuestionLabelsFromActivities([labelActivity('A life of habits', 'true_false', { items: mkItems(2) })], true), ['Câu 1', 'Câu 2']);
assert.deepEqual(extractQuestionLabelsFromActivities([labelActivity('B1', 'true_false', { items: mkItems(1) }), labelActivity('B2. Complete', 'true_false', { items: mkItems(1) })], true), ['B1', 'B2']);
assert.deepEqual(extractQuestionLabelsFromActivities([labelActivity('B1', 'true_false', { items: mkItems(2) })], true), ['Câu 1', 'Câu 2']);
assert.deepEqual(extractQuestionLabelsFromActivities([structured[0], structured[0]], true),
  ['HĐ1 · Câu 1', 'HĐ1 · Câu 2', 'HĐ2 · Câu 1', 'HĐ2 · Câu 2']);
assert.deepEqual(extractQuestionLabelsFromActivities([labelActivity('E', 'true_false', {
  items: [{ id: '2', text: 'two' }, { id: '7', text: 'seven' }],
})], true), ['E2', 'E7']);
assert.deepEqual(extractQuestionLabelsFromActivities([labelActivity('B', 'true_false', {
  items: [{ id: 'opaque', text: 'first' }, { id: '1', text: 'second' }],
})], true), ['B1', 'B2']);
