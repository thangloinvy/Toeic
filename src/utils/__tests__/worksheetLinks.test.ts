import assert from 'node:assert/strict';
import { splitWorksheetLinks } from '../worksheetLinks';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WorksheetInlineLinks } from '../../components/shared/WorksheetInlineLinks';

const bare = 'Record all four: https://vocaroo.com/. Then copy your link.';
const named = '[Record your voice](https://vocaroo.com/)';
assert.deepEqual(splitWorksheetLinks(bare), [
  { kind: 'text', text: 'Record all four: ' },
  { kind: 'link', text: 'https://vocaroo.com/', href: 'https://vocaroo.com/' },
  { kind: 'text', text: '.' }, { kind: 'text', text: ' Then copy your link.' },
]);
assert.deepEqual(splitWorksheetLinks(named), [{ kind: 'link', text: 'Record your voice', href: 'https://vocaroo.com/' }]);
assert.equal(splitWorksheetLinks('http://example.com').filter(x => x.kind === 'link').length, 1);
for (const input of ['[X](javascript:alert(1))', '[X](data:text/html,hi)', 'https://teacher:password@example.com', '![alt](https://example.com/image.png)', '[X](file:///etc/passwd)']) {
  assert.equal(splitWorksheetLinks(input).filter(x => x.kind === 'link').length, 0, input);
}
const html = renderToStaticMarkup(createElement(WorksheetInlineLinks, { text: `Line 1\n${named} <script>evil</script>` }));
assert.match(html, /href="https:\/\/vocaroo.com\/"/);
assert.match(html, /target="_blank"/);
assert.match(html, /rel="noopener noreferrer"/);
assert.match(html, /Record your voice/);
assert.match(html, /&lt;script&gt;/);
assert.ok(html.includes('Line 1\n'));
console.log('PASS worksheet raw and named links, safe new tabs, text escaping and line breaks');
