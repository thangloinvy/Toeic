import assert from 'node:assert/strict';
import { getTrueFalseReasonAnswerKey, type ReadingActivityRecord, type ReadingStudentActivityAnswer, type TrueFalsePayload } from '../../types/reading';
import { buildReadingNavigation } from '../../components/reading/readingQuestionNavModel';
import { firstMissingCorrection, needsCorrection } from '../trueFalse';
import { mergeBulkTypedActivityContent, parseBulkTypedActivityContent, parseReadingBulkInput } from '../readingBulkParser';
import { WORKSHEET_MARKDOWN_TEMPLATES } from '../worksheetMarkdownTemplates';
import { formatVideoChoice, formatVideoPrompt, submittedVideoAnswer, videoAnswerComplete, videoChoice, videoPrompt } from '../videoTrueFalse';
import { buildWorksheetAuthorLayout } from '../videoWorksheetInlineAnswers';
import { matchVideoMcqAnswer } from '../videoWorksheetGrading';

const items = [{ id: 'x', text: 'Mia ran.' }, { id: 'y', text: 'Mia slept.' }];
const activity: ReadingActivityRecord = {
  id: 'a', section_id: 's', sort_order: 1, grading_mode: 'auto', answer_key: { x: true, y: false },
  activity_type: 'true_false', instruction: 'Choose.', payload: { items, require_false_reason: true },
};
const reasonKey = getTrueFalseReasonAnswerKey(activity.id);
for (const audio_url of [undefined, 'audio.mp3']) {
  const act = { ...activity, payload: { ...activity.payload, audio_url } };
  for (const x of ['', ' \n ', ' Mia ran. ', 'Mia walked.']) {
    const answers: Record<string, ReadingStudentActivityAnswer> = { a: { x: false, y: true }, [reasonKey]: { x } };
    const valid = x === 'Mia walked.';
    assert.equal(firstMissingCorrection([act], answers)?.itemId, valid ? undefined : 'x');
    assert.deepEqual(buildReadingNavigation([act], answers)[0].rows.map(row => row.answered), [valid, true]);
  }
  assert.equal(firstMissingCorrection([act], { a: { x: true, y: false }, [reasonKey]: { x: 'Hidden' } })?.itemId, 'y');
}
assert.equal(needsCorrection({ ...activity, instruction: 'Correct the false statements.',
  payload: { items, require_false_reason: false } }), false);
const templates = WORKSHEET_MARKDOWN_TEMPLATES.filter(t => t.type === 'true_false');
assert.equal(templates.length, 2);
const imported = parseReadingBulkInput(templates.map(t => t.snippet).join('\n\n'), { contentKind: 'worksheet' });
assert.deepEqual(imported.sections.flatMap(s => s.activities.map(a =>
  (a.payload as TrueFalsePayload).require_false_reason)), [false, true]);
const typed = parseBulkTypedActivityContent('true_false', '[type: true_false_correction]\n1. Mia ran. (F)')!;
assert.equal((typed.payload as TrueFalsePayload).require_false_reason, true);
for (const mode of ['append', 'replace'] as const) {
  const merged = mergeBulkTypedActivityContent({ activityType: 'true_false', currentPayload: activity.payload,
    currentAnswerKey: activity.answer_key, parsed: parseBulkTypedActivityContent('true_false', '1. Mia slept. (T)')!, mode });
  assert.equal((merged.payload as TrueFalsePayload).require_false_reason, true);
}

const plain = formatVideoPrompt('true_false', 'Mia ran.');
const correction = formatVideoPrompt('true_false_correction', 'Mia ran.');
const authored = buildWorksheetAuthorLayout(`1. ${plain} [[answer]]\n2. ${correction} [[answer]]`);
assert.ok(authored.kind === 'inline');
assert.deepEqual(authored.questions, [plain, correction]);
assert.equal(videoPrompt(correction).statement, 'Mia ran.');
assert.ok(videoAnswerComplete(plain, 'False'));
assert.ok(videoAnswerComplete(correction, 'True'));
assert.ok(!videoAnswerComplete(correction, 'False\n   '));
assert.ok(!videoAnswerComplete(correction, 'False\nMia ran.'));
const draft = formatVideoChoice(true, 'Mia walked.');
assert.equal(videoChoice(draft).rewrite, 'Mia walked.');
assert.equal(submittedVideoAnswer(correction, draft), 'True');
const answer = formatVideoChoice(false, 'Mia walked.');
assert.ok(videoAnswerComplete(correction, answer));
assert.ok(matchVideoMcqAnswer(answer, 'F', correction));
assert.ok(!matchVideoMcqAnswer(answer, 'True', correction));
assert.ok(!matchVideoMcqAnswer(answer, 'False', 'Unrelated open question'));
