import assert from 'node:assert/strict';
import {
  buildWorksheetAuthorLayout, resolveWorksheetInlineAnswers, splitWorksheetBlanks, worksheetAnchor,
} from '../videoWorksheetInlineAnswers';

async function main() {
  const source = [
    '# Community project', 'What should we collect? [[answer]]', '',
    '| Group | Action |', '| --- | --- |', '| Helpers | [[answer]] |',
    '| Partners | Where did they go? [[answer]] |', '', '1. Why did they act? [[answer]]',
  ].join('\n');
  const authored = buildWorksheetAuthorLayout(source);
  assert.equal(authored.kind, 'inline');
  if (authored.kind !== 'inline') throw new Error('Expected valid author layout');
  assert.deepEqual(authored.questions, ['What should we collect?', 'Action · Helpers',
    'Action · Partners: Where did they go?', 'Why did they act?']);
  const inline = await resolveWorksheetInlineAnswers(source, authored.questions);
  assert.equal(inline?.count, 4);
  assert.deepEqual(inline?.slots.get(worksheetAnchor.cell(2, 1, 1))?.map(slot => slot.index), [2]);
  assert.match(inline?.slots.get(worksheetAnchor.cell(2, 1, 1))?.[0].label ?? '', /Action.*Partners/);
  assert.equal(await resolveWorksheetInlineAnswers(source, [...authored.questions].reverse()), null);
  assert.equal(await resolveWorksheetInlineAnswers(source, authored.questions.slice(0, -1)), null);

  for (const invalid of [
    'What happened? [[answer]] [[answer]]',
    '## [[answer]]',
    '[[answer]]',
    'What happened? [[answer]] then explain.',
    'Inline code: \x60[[answer]]\x60',
    '[Label](https://invalid.example/[[answer]])',
    '![Photo [[answer]]](data:image/png;base64,invalid)',
    '| A [[answer]] | B |\n| --- | --- |\n| x | y |',
    Array.from({ length: 61 }, (_, n) => 'Prompt ' + n + ' [[answer]]').join('\n'),
  ]) assert.equal(buildWorksheetAuthorLayout(invalid).kind, 'invalid', invalid);

  const legacySource = '# Practice\n\n1. Original **first** prompt?\n2. Original second prompt?';
  const exact = await resolveWorksheetInlineAnswers(legacySource, ['Original second prompt?', 'Original first prompt?']);
  assert.equal(exact?.count, 2);
  assert.deepEqual(exact?.slots.get(worksheetAnchor.item(1, 0))?.map(slot => slot.index), [1]);
  assert.deepEqual(exact?.slots.get(worksheetAnchor.item(1, 1))?.map(slot => slot.index), [0]);
  assert.equal(await resolveWorksheetInlineAnswers(legacySource, ['Original second prompt?', 'Unmatched']), null);
  assert.equal(await resolveWorksheetInlineAnswers(legacySource, ['Original second prompt?', 'Original second prompt?']), null);
  assert.equal(await resolveWorksheetInlineAnswers('Repeat me?\n\nRepeat me?', ['Repeat me?']), null);
  assert.equal(await resolveWorksheetInlineAnswers(legacySource, Array.from({ length: 38 }, (_, i) => 'Prompt ' + i)), null);
  assert.deepEqual(splitWorksheetBlanks('1 ___ and 2 ______.'), ['1 ', ' and 2 ', '.']);
  console.log('PASS worksheet markers, table labels, original indexes and fail-closed legacy binding');
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
