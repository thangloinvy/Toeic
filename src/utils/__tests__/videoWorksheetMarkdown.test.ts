import assert from 'node:assert/strict';
import {
  parseEmbeddedWorksheetImage, parseVideoWorksheetMarkdown, safeWorksheetLink,
} from '../videoWorksheetMarkdown';

const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/X1cAAAAASUVORK5CYII=';
assert.equal(parseEmbeddedWorksheetImage(validPng), validPng);
const validWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAoAAAAfQnUZ1sf+BiOh/AAA=';
assert.equal(parseEmbeddedWorksheetImage(validWebp), validWebp);
assert.equal(parseEmbeddedWorksheetImage(validPng.replace('image/png', 'image/jpeg')), null);
assert.equal(parseEmbeddedWorksheetImage('data:image/svg+xml;base64,AAAAAAA='), null);
assert.equal(parseEmbeddedWorksheetImage('https://invalid.example/image.webp'), null);
assert.equal(safeWorksheetLink('javascript:alert(1)'), null);
assert.equal(safeWorksheetLink('https://teacher:secret@invalid.example'), null);
assert.equal(safeWorksheetLink('https://example.invalid/teacher-video?q=synthetic'), 'https://example.invalid/teacher-video?q=synthetic');

const source = [
  '# Synthetic worksheet', '### Part 1', '**a** “Write ____” † ©.', '2. First item', '3. Second item', '',
  `![An image](${validPng})`, '',
  '| Tool | Use | Result |', '| --- | --- | --- |', '| Toy | | None |',
  '<img src="https://invalid.example/pixel" onload="alert(1)">',
].join('\n');
const blocks = parseVideoWorksheetMarkdown(source);
assert.deepEqual(blocks.map((b) => b.kind), ['heading', 'heading', 'paragraph', 'list', 'image', 'table', 'paragraph']);
assert.deepEqual(blocks[2], { kind: 'paragraph', text: '**a** “Write ____” † ©.' });
assert.deepEqual(blocks[3], { kind: 'list', ordered: true, items: [{ number: 2, text: 'First item' }, { number: 3, text: 'Second item' }] });
assert.deepEqual(blocks[5], { kind: 'table', columns: ['Tool', 'Use', 'Result'], rows: [['Toy', '', 'None']] });
assert.equal(parseVideoWorksheetMarkdown('x'.repeat(700_001)).length, 0);
const images = parseVideoWorksheetMarkdown(Array.from({ length: 6 }, () => `![An image](${validPng})`).join('\n'));
assert.equal(images.filter((block) => block.kind === 'image' && block.src).length, 5);
console.log('PASS video worksheet Markdown safe images, table/empty cells, exact punctuation and length bounds');
