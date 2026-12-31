import assert from 'node:assert/strict';
import type { ReadingActivityRecord, ReadingChapterScope, ReadingSectionRecord, ReadingSubmissionRecord } from '../../types/reading';
import { chapterPlan, chapterList, markChapterRead, resolveScope } from './chapterScope';
import { buildBookActivityProgress } from './bookActivityProgress';

const chapters: ReadingSectionRecord[] = [1, 2, 3, 4].map(i => ({
  id: 'c' + i, title: 'Chapter ' + i, book_id: 'b', sort_order: i, category: 'chapter_check',
  content_markdown: 'Text.', is_unlocked: true,
}));
const sections: ReadingSectionRecord[] = [...chapters.slice().reverse(), { ...chapters[0], id: 'other', book_id: 'x' },
  { ...chapters[1], id: 'gloss', category: 'vocabulary' }];
const scope: ReadingChapterScope = { mode: 'multiple', chapter_ids: ['c3', 'c1'], allow_reread: true, require_read: true };
const act: ReadingActivityRecord = { id: 'check', section_id: 'c3', sort_order: 1, grading_mode: 'teacher_review',
  title: 'Practice', instruction: 'Explain.', activity_type: 'short_answer', answer_key: null,
  payload: { chapter_scope: scope, questions: [{ id: '1', prompt: 'Who?' }, { id: '2', prompt: 'Why?' }] } };
assert.deepEqual(chapterList(sections, 'b'), chapters);
assert.equal(resolveScope(scope, chapters, 'c2').valid, false);
assert.equal(resolveScope({ ...scope, chapter_ids: ['c1','other'] }, chapters, 'c3').valid, false);
assert.equal(resolveScope({ ...scope, chapter_ids: ['c1','c1'] }, chapters, 'c3').valid, false);
assert.equal(resolveScope({ ...scope, mode: 'single', chapter_ids: ['c2'] }, chapters, 'c3').valid, true);
assert.equal(resolveScope({ ...scope, mode: 'book' }, chapters, 'c3').valid, false);
assert.deepEqual(resolveScope({ ...scope, mode: 'book', chapter_ids: [] }, chapters, 'c4').sources, chapters);
const subs = new Map<string, ReadingSubmissionRecord>();
const answers = { check: { responses: { '1': 'Sam' } } };
const drafts = { c1: markChapterRead({}, 'c1'), c3: markChapterRead(answers, 'c3') };
const plan = () => chapterPlan(sections, [act], 'b', subs, drafts);
const host = plan().byHost.get('c3')!;
assert.equal(host.label, 'Chương 1, 3');
assert.deepEqual(host.missing, []);
assert.equal(host.total, 2);
assert.equal(host.answered, 1);
assert.equal(host.submitted, false);
assert.equal(plan().bySource.has('c2'), false);
assert.equal(plan().bySource.get('c1')?.length, 1);
assert.equal(buildBookActivityProgress(sections, [act], subs, drafts).total, 1);
chapters[0].is_unlocked = false;
assert.deepEqual(plan().byHost.get('c3')!.missing.map(c => c.id), ['c1']);
assert.equal(plan().read.has('c1'), false);
scope.require_read = false;
scope.allow_reread = false;
assert.deepEqual(plan().byHost.get('c3')!.missing, []);
assert.equal(plan().byHost.get('c3')!.allowReread, false);
assert.equal(chapterPlan(sections, [{ ...act, payload: {} }], 'b', subs, drafts).byHost.size, 0);
console.log('PASS chapter scopes, anchor, independent reading progress, locks, question totals and single ownership');
