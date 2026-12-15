import assert from 'node:assert/strict';
import {
  buildWorksheetAuthorLayout, normalizeWorksheetRevisionMarkdown, resolveWorksheetInlineAnswers, validateWorksheetRevisionEdit, splitWorksheetBlanks, worksheetAnchor,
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
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/X1cAAAAASUVORK5CYII=';
  // Non-ascending visual order mirrors old worksheets, without copying their source.
  const numbered = [
    '# Original Title', '', '1. First prompt [[answer:1]]', '',
    '![Example](' + png + ')', '', '[[answer:2:image]]', '',
    '| Team | Reason | Details |', '| --- | --- | --- |',
    '| Example | [[answer:3]] | Amount ___[[answer:5]] |',
    '| Another | [[answer:4]] | Done |',
  ].join('\n');
  assert.equal(buildWorksheetAuthorLayout(numbered).kind, 'inline');
  for (const revised of [
    '\n' + numbered.replace('Original Title', 'New Title') + '\n',
    numbered.replace('1. First prompt [[answer:1]]', '1. **Updated prompt**[[answer:1]].'),
    numbered.replace('First prompt [[answer:1]]', '**Please state why [[answer:1]]**'),
    numbered.replace('[[answer:2:image]]\n\n', '[[answer:2:image]]\nExplain the picture.\n\n'),
    numbered.replace('Amount ___[[answer:5]]', 'Total ___ [[answer:5]]').replace('| Example |', '| Corrected team label |'),
  ]) assert.equal(validateWorksheetRevisionEdit(numbered, revised, 5), null, 'Harmless revision should preserve anchors');
  const cosmetics = numbered.replace('First prompt [[answer:1]]', '**Updated prompt[[answer:1]]**.')
    .replace('___[[answer:5]]', '___ [[answer:5]]')
    .replace('[[answer:2:image]]\n\n', '[[answer:2:image]]\nPicture note.\n\n');
  const canonical = normalizeWorksheetRevisionMarkdown(cosmetics);
  assert.match(canonical, /\*\*Updated prompt\*\*\. \[\[answer:1\]\]/);
  assert.match(canonical, /___\[\[answer:5\]\]/);
  assert.match(canonical, /\[\[answer:2:image\]\]\n\nPicture note\./);
  assert.equal(normalizeWorksheetRevisionMarkdown(canonical), canonical);
  for (const invalid of [
    numbered.replace('[[answer:1]]', ''),
    numbered.replace('[[answer:1]]', '[[answer:1]] [[answer:1]]'),
    numbered.replace('[[answer:3]]', '[swap]').replace('[[answer:5]]', '[[answer:3]]').replace('[swap]', '[[answer:5]]'),
    numbered.replace('| Example | [[answer:3]] | Amount ___[[answer:5]] |', '| Example [[answer:3]] | No | Amount ___[[answer:5]] |'),
    numbered.replace('___[[answer:5]]', '[[answer:5]]'),
    numbered.replace('___[[answer:5]]', '___[[answer:5]] and ___'),
    numbered.replace('First prompt [[answer:1]]', '[First [[answer:1]]](https://example.test)'),
    numbered.replace('First prompt [[answer:1]]', 'First prompt \\[[answer:1]]'),
    numbered.replace('1. First prompt [[answer:1]]', '```md\nFirst prompt [[answer:1]]\n```'),
    numbered.replace('[[answer:2:image]]', 'Paragraph before marker\n[[answer:2:image]]'),
    numbered.replace('1. First prompt [[answer:1]]', '1. First prompt\n2. Another prompt [[answer:1]]'),
    numbered.replace('| Example | [[answer:3]] | Amount ___[[answer:5]] |', '| No marker | No | No |\n| Example | [[answer:3]] | Amount ___[[answer:5]] |'),
  ]) assert.ok(validateWorksheetRevisionEdit(numbered, invalid, 5), 'A changed or hidden binding was accepted');
  console.log('PASS worksheet markers, table labels, original indexes and fail-closed legacy binding');
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
