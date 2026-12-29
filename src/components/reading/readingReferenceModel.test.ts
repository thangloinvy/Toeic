import assert from 'node:assert/strict';
import { resolveReadingReference } from './readingReferenceModel';

const book = { title: 'The Life and Diaries of Anne Frank' };
const section = {
  title: 'Anne Frank’s Family Tree',
  content_markdown: `63

Anne Frank's family tree

Alice Betty (Omi Frank) Rosa (Oma Hollander) m. Abraham Hollander m. Michael Frank

Otto m. Edith Robert Helene Herbert Walter Betti Julius m. Erich Elias

Stephan Bernd Margot Anne

About this family tree • 'm.' means 'married to' • Anne and her sister Margot called their grandmothers Omi Frank and Oma Hollander; 'Omi' and 'Oma' mean 'Grandma' (a short word for 'Grandmother')`,
};
const page = resolveReadingReference(book, section, 0);
assert.ok(page?.kind === 'family-tree');
const { sides, adults, immediate } = page.data;
const families = [...sides.map(side => side.grandparents), ...sides.map(side => side.featured)];
assert.deepEqual(families.map(({ parents, children }) => [
  parents.map(p => p.name), children.map(p => p.name),
]), [
  [['Michael', 'Alice Betty'], ['Robert', 'Otto', 'Herbert', 'Helene']],
  [['Abraham', 'Rosa'], ['Julius', 'Walter', 'Betti', 'Edith']],
  [['Erich Elias', 'Helene'], ['Stephan', 'Bernd']],
  [['Otto', 'Edith'], ['Margot', 'Anne']],
]);
assert.equal(sides[1].featured, immediate);
const people = new Set(families.flatMap(family => [...family.parents, ...family.children]));
assert.equal(people.size, 17);
assert.equal(new Set([...people].map(p => p.fullName)).size, 17);
assert.equal([...people].filter(p => p.gender === 'female').length, 7);
assert.equal([...people].filter(p => p.gender === 'male').length, 10);
for (const person of people) {
  assert.ok(person.role && person.roleVi && person.sentence && person.translation);
}
for (const { grandparents, featured } of sides) {
  const indices = grandparents.children.map(person => adults.indexOf(person));
  assert.ok(Math.min(...indices) >= 0);
  assert.equal(Math.max(...indices) - Math.min(...indices) + 1, indices.length);
  const left = adults.indexOf(featured.parents[0]);
  assert.ok(left >= 0);
  assert.equal(adults[left + 1], featured.parents[1]);
}
const reformatted = section.content_markdown.replaceAll("'", '’').replace(/\s+/g, ' ');
assert.equal(resolveReadingReference(book, { ...section, content_markdown: reformatted }, 0)?.kind, 'family-tree');
assert.equal(resolveReadingReference(book, section, 1), null);
assert.equal(resolveReadingReference({ ...book, content_kind: 'worksheet' }, section, 0), null);
assert.equal(resolveReadingReference({ ...book, worksheet_class_id: 'test' }, section, 0), null);
assert.equal(resolveReadingReference({ title: 'Another book' }, section, 0), null);
assert.equal(resolveReadingReference(book, { ...section, title: 'Chapter 1' }, 0), null);
assert.equal(resolveReadingReference(book, { ...section, content_markdown: section.content_markdown + ' New note.' }, 0), null);
const dates = { title: 'Timeline', content_markdown: '1929 • June Anne is born. 1942 • June Anne starts her diary.' };
assert.equal(resolveReadingReference(book, dates, 0)?.kind, 'timeline');
assert.equal(resolveReadingReference(book, dates, 1), null);
assert.equal(resolveReadingReference({ ...book, content_kind: 'worksheet' }, dates, 0), null);
