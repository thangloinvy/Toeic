import assert from 'node:assert/strict';
import type { ReadingActivityRecord, ReadingStudentActivityAnswer } from '../../types/reading';
import { evaluateReadingActivity } from '../../utils/readingEngine';
import { buildReadingNavigation } from './readingQuestionNavModel';
import { buildSentenceStories, changeStory, remainingUses, storyChildren, storyNavigation, storyReviewActivities } from './sentenceStoryModel';

const match: ReadingActivityRecord = {
  id: 'm', title: 'Exercise 2 — Part A', section_id: 'after', sort_order: 1, grading_mode: 'auto',
  instruction: 'Match these halves of sentences about Buck and Spitz. Add connecting words in Part B.',
  activity_type: 'matching', payload: {
    left_items: [{ id: 'l1', text: 'After that, he ran' }, { id: 'l2', text: 'Spitz hated Buck' }],
    right_items: [{ id: '9', text: '___ he was angry.' }, { id: '11', text: '___ it was time.' }],
  }, answer_key: { l1: '11', l2: '9' },
};
const bank: ReadingActivityRecord = {
  ...match, id: 'b', title: 'Exercise 2 — Part B', sort_order: 2, instruction: 'Use each once.',
  activity_type: 'fill_word_bank', payload: {
    variant: 'sentence_list', word_bank: ['because','when'], reusable: false,
    items: [{ id: 'x', text: '11. ___ it was time.' }, { id: 'y', text: '9. ___ he was angry.' }],
  }, answer_key: { x: 'when', y: 'because' },
};
const order: ReadingActivityRecord = {
  ...bank, id: 'o', title: 'Exercise 2 — Part C', sort_order: 3,
  instruction: 'Put the sentence beginnings in story order.', activity_type: 'ordering',
  payload: { items: [{ id: 's', text: 'Spitz hated Buck' }, { id: 't', text: 'After that, he ran' }] },
  answer_key: ['s', 't'],
};
const activities = [match,bank,order];
type Answers = Record<string, ReadingStudentActivityAnswer>;
const read = (answers: Answers) => buildSentenceStories(activities, answers).get('m')!;
const nav = (a: Answers) => storyNavigation(buildReadingNavigation(activities, a), buildSentenceStories(activities, a));
const start: Answers = { other: ['keep'] };
const story = read(start);
assert.equal(story.title, 'Bài 2 · Buck và Spitz');
assert.deepEqual(story.rows.map(r => [r.leftId, r.orderId]), [['l2','s'],['l1','t']]);
assert.equal(nav(start).length, 1);
assert.equal(nav(start)[0].rows.length, 1);
const first = changeStory(start, story, { type: 'add', leftId: 'l2', endingId: '9', word: 'because' });
assert.deepEqual(first, { other: ['keep'], m: { l2: '9' }, b: { y: 'because' } });
assert.equal(remainingUses(read(first), 'because'), 0);
assert.equal(changeStory(first, read(first), { type: 'add', leftId: 'l1', endingId: '11', word: 'because' }), first);
assert.equal(changeStory(first, read(first), { type: 'add', leftId: 'l1', endingId: '9', word: 'when' }), first);
assert.equal(changeStory(first, read(first), { type: 'order', ids: ['s','t'] }), first);
const both = changeStory(first, read(first), { type: 'add', leftId: 'l1', endingId: '11', word: 'when' });
assert.equal(nav(both)[0].rows[0].answered, false);
assert.equal(changeStory(both, read(both), { type: 'order', ids: ['s','s'] }), both);
const done = changeStory(both, read(both), { type: 'order', ids: ['s','t'] });
assert.equal(nav(done)[0].rows[0].answered, true);
assert.deepEqual(activities.map(a => evaluateReadingActivity(a, done[a.id]).score), [2,2,2]);
const review = storyReviewActivities(activities, buildSentenceStories(activities, done));
assert.deepEqual(review.map(a => a.title), ['Bài 2 · Ghép hai vế', 'Bài 2 · Từ nối', 'Bài 2 · Thứ tự sự kiện']);
assert.deepEqual(review.map(a => evaluateReadingActivity(a, done[a.id]).score), [2,2,2]);
assert.equal(match.title, 'Exercise 2 — Part A');
const removed = changeStory(done, read(done), { type: 'remove', leftId: 'l1' });
assert.deepEqual(removed, first);
assert.equal(remainingUses(read(removed), 'when'), 1);
assert.deepEqual(changeStory(removed, read(removed), { type: 'undo', previous: read(done) }), done);
assert.deepEqual(start, { other: ['keep'] });

// A legacy draft can have all matches before the first connector. Preserve other matches.
const old: Answers = { m: { l1: '11', l2: '9' } };
const resumed = changeStory(old, read(old), { type: 'add', leftId: 'l2', endingId: '9', word: 'when' });
assert.deepEqual(resumed, { m: old.m, b: { y: 'when' } });
assert.equal(evaluateReadingActivity(bank, resumed.b).score, 0);
assert.equal(buildSentenceStories([match, bank], {}).size, 0);
for (const o of [
  { ...order, section_id: 'other' }, { ...order, title: 'Exercise 3' },
  { ...order, payload: { ...order.payload, audio_url: 'story.mp3' } },
  { ...order, payload: { ...order.payload, example_text: 'A sample' } },
  { ...order, payload: { items: [{ id: 'x', text: 'Other sentence' }, { id: 'y', text: 'Spitz hated Buck' }] } },
  { ...order, payload: { items: [{ id: 'x', text: 'Spitz hated Buck' }, { id: 'y', text: 'Spitz hated Buck' }] } },
]) assert.equal(buildSentenceStories([match, bank, o], {}).size, 0);
const generic = buildSentenceStories([{ ...match, title: 'Bài 2', instruction: 'Nối hai vế câu.' }, bank, order], {}).get('m');
assert.equal(generic?.title, 'Bài 2 · Ghép câu kể chuyện');
assert.equal(generic?.rows[0].leftId, 'l1');

// Buck's writing remains a teacher-reviewed response, including drafts made before the merge.
const opinion: ReadingActivityRecord = {
  ...match, id: 'w', title: 'Activity 3 — Your opinion', sort_order: 4, grading_mode: 'teacher_review',
  activity_type: 'short_answer', instruction: "What did you think about the characters in this story? Were they nice or nasty, clever or stupid? Did you feel sorry for any of them? Were they brave? Choose some characters, and complete some of these sentences.\n\nBuck / the fat man / Manuel / François / Perrault / Hal / Mercedes / John Thornton",
  payload: { questions: [{ id: 'reply', prompt: "Choose and complete some of these sentences:\n1. I feel sorry for ___ because ___.\n2. I think ___ was right/wrong to ___.\n3. I think ___ did a very bad/good/brave thing when ___.\n4. I think ___ did a very clever/stupid/brave thing when ___.\n5. I think ___ was stupider/nicer/nastier than ___ because ___." }] }, answer_key: null,
};
const combined = [...activities, opinion];
const join = (answers: Answers) => buildSentenceStories(combined, answers).get('m')!;
const combinedNav = (a: Answers) => storyNavigation(buildReadingNavigation(combined, a), buildSentenceStories(combined, a));
assert.deepEqual([...storyChildren(buildSentenceStories(combined, done))], ['b','o','w']);
assert.equal(combinedNav(done).length, 1);
assert.equal(combinedNav(done)[0].rows[0].label, '2–3');
assert.equal(combinedNav(done)[0].rows[0].answered, false);
assert.equal(join(done).opinion?.patterns.length, 5);
const draft = { ...done, w: { responses: { reply: 'I feel sorry for Hal because ' }, redo_rewrites: { reply: 'Keep' } } };
assert.equal(join(draft).opinion?.text, draft.w.responses.reply);
assert.equal(combinedNav(draft)[0].rows[0].answered, false);
assert.equal(join({ ...done, w: { responses: { reply: 'Buck knew what he had to do and who to turn to' } } }).opinion?.written, true);
assert.equal(join({ ...done, w: { responses: { reply: 'I think John Thornton was nicer than Hal because ' } } }).opinion?.written, false);
const written = changeStory(draft, join(draft), { type: 'opinion', text: 'Buck was brave.' });
const expected: Answers = { ...draft, w: { ...draft.w, responses: { reply: 'Buck was brave.' } } };
assert.deepEqual(written, expected);
assert.equal(combinedNav(written)[0].rows[0].answered, true);
const editStory = changeStory(written, join(written), { type: 'remove', leftId: 'l2' });
assert.equal(combinedNav(editStory)[0].rows[0].answered, false);
assert.deepEqual(editStory.w, written.w);
const recent = changeStory(editStory, join(editStory), { type: 'opinion', text: 'Buck was loyal.' });
assert.deepEqual(changeStory(recent, join(recent), { type: 'undo', previous: join(written) }), { ...written, w: recent.w });
const grades = storyReviewActivities(combined, buildSentenceStories(combined, written));
assert.deepEqual(grades.map(a => a.id), ['m', 'b', 'o', 'w']);
assert.equal(grades[3].grading_mode, 'teacher_review');
assert.equal(grades[3].title, 'Bài 2–3 · Nêu cảm nghĩ');
assert.deepEqual(grades.slice(0,3).map(a => evaluateReadingActivity(a, written[a.id]).score), [2,2,2]);
for (const other of [
  { ...opinion, section_id: 'elsewhere' }, { ...opinion, title: 'Activity 4 — Your opinion' },
  { ...opinion, instruction: 'Tell us about another story' },
  { ...opinion, payload: { questions: [{ id: 'q1', prompt: 'What do you think?' }] } },
  { ...opinion, payload: { ...opinion.payload, audio_url: 'sound.mp3' } },
]) {
  const groups = buildSentenceStories([...activities, other], done);
  assert.equal(groups.get('m')?.opinion, undefined);
  assert.equal(storyChildren(groups).has(other.id), false);
}
