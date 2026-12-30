import assert from 'node:assert/strict';
import type { ReadingActivityRecord, ReadingSectionRecord } from '../../types/reading';
import { extractBookGlossaryEntries } from '../../utils/readingAnalyticsAndVault';
import { buildReadingNavigation } from './readingQuestionNavModel';
import { combineSentences, dialogueText, includesConnector, referenceChapters, sentencePair,
  writingOptions, writingTurns } from './writingTemplateModel';

const pair = sentencePair('Mia was tired. She kept playing.')!;
assert.deepEqual(pair, ['Mia was tired', 'She kept playing']);
assert.equal(combineSentences(pair, 'although', false), 'Although Mia was tired, she kept playing.');
assert.equal(combineSentences(pair, 'although', true), 'Although she kept playing, Mia was tired.');
assert.equal(combineSentences(pair, 'so', true), 'She kept playing, so Mia was tired.');
assert.equal(combineSentences(['It snowed', 'I stayed home'], 'so', false), 'It snowed, so I stayed home.');
assert.equal(sentencePair('Just one sentence.'), null);
assert.equal(sentencePair('One. Two. Three.'), null);
assert.equal(includesConnector('So, here we are.', 'so'), true);
assert.equal(includesConnector('She sometimes runs.', 'so'), false);

const names = writingOptions({ writing_options: 'Ari, Jo | Ari' });
const turns = writingTurns(names, '')!;
assert.equal(dialogueText(turns), '');
turns[1].text = 'Where are we?';
assert.equal(dialogueText(turns), 'Jo: Where are we?');
assert.deepEqual(writingTurns(names, dialogueText(turns), turns), turns);
assert.equal(writingTurns(names, 'Earlier free text', turns), null);
assert.equal(writingTurns(['Ari', 'Mo'], dialogueText(turns), turns), null);
const exercise: ReadingActivityRecord = { id: 'activity', section_id: '4', sort_order: 1, title: 'Chapters 2–4',
  activity_type: 'short_answer', grading_mode: 'teacher_review', answer_key: null, instruction: 'Write.',
  payload: { questions: [{ id: 'q', prompt: 'Write.' }], writing_template: 'dialogue' } };
const answer = { activity: { responses: { q: '' }, dialogue_drafts: { q: turns } } };
assert.equal(buildReadingNavigation([exercise], answer)[0].rows[0].answered, false);
answer.activity.responses.q = dialogueText(turns);
assert.equal(buildReadingNavigation([exercise], answer)[0].rows[0].answered, true);
const chapters: ReadingSectionRecord[] = [2, 3, 4].map(n => ({
  id: String(n), book_id: 'b', title: 'Chapter ' + n + ': Name', is_unlocked: true,
  category: 'chapter_check', sort_order: n, content_markdown: 'A passage.',
}));
assert.deepEqual(referenceChapters(exercise, chapters).map(x => x.n), [2, 3, 4]);
exercise.title = 'Exercise 2';
exercise.instruction = 'Check with Chapters 2 and 4.';
assert.deepEqual(referenceChapters(exercise, chapters).map(x => x.n), [2, 4]);
chapters[0].is_unlocked = false;
assert.deepEqual(referenceChapters(exercise, [{ ...chapters[0], book_id: 'other', is_unlocked: true }, ...chapters]).map(x => x.n), [4]);
const glossary: ReadingSectionRecord = { ...chapters[1], category: 'vocabulary',
  content_markdown: '| Word | Meaning |\n|---|---|\n| ice hockey | a sport |\n| Ice Hockey | repeated |' };
const terms = extractBookGlossaryEntries('Demo', [glossary]);
assert.equal(terms.length, 1);
assert.equal(terms[0].word, 'ice hockey');
assert.equal(terms[0].meaning, 'a sport');
assert.equal(extractBookGlossaryEntries('Demo', [{ ...glossary, category: 'language' }]).length, 0);
assert.equal(extractBookGlossaryEntries('Demo', [{ ...glossary, content_markdown: glossary.content_markdown?.replace('Word', 'Score') }]).length, 0);
assert.equal(extractBookGlossaryEntries('Demo', [{ ...glossary, is_unlocked: false }]).length, 0);
