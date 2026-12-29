import assert from 'node:assert/strict';
import { referenceTimeline } from './referenceTimelineModel';

const title = 'The Life and Diaries of Anne Frank';
const section = {
  title: 'Timeline',
  content_markdown: `64

Timeline

1929 • 12' June Anne Frank is born in Frankfurt, Germany • October World economy crashes 1933• January Hitler becomes Chancellor of Germany

1939 • September Hitler's Nazis invade Poland; France and Britain go to war against

1944 * August The annexe is discovered by the Nazis • August The Allies reach Paris and the city is liberated
1963 January Anne Frank Foundation starts`,
};
const result = referenceTimeline(title, section, 0);
assert.ok(result);
assert.equal(result.total, 7);
assert.deepEqual(result.years.map(group => group.year), ['1929', '1933', '1939', '1944', '1963']);
assert.equal(result.years[0].events[0].date, '12 June');
assert.equal(result.years[2].events[0].text, 'Hitler’s Nazis invade Poland.');
assert.deepEqual(result.years[3].events.map(e => [e.date, e.personal]), [['August', true], ['August', false]]);
assert.equal(result.glossary.length, 2);
const corrected = { ...section, content_markdown: section.content_markdown.replace('against', 'against Germany.') };
assert.ok(referenceTimeline(title, corrected, 0)?.years[2].events[0].text.endsWith('against Germany.'));
assert.equal(referenceTimeline(title, section, 1), null);
assert.equal(referenceTimeline(title, { ...section, title: 'Chapter 1' }, 0), null);
for (const content_markdown of ['', '1929 • Unknown A', '1933 • May A 1934 • Missing date',
  '1933 • May A 1934 • May B ![map](image)', '1934 • May A 1933 • May B']) {
  assert.equal(referenceTimeline(title, { ...section, content_markdown }, 0), null);
}
const other = referenceTimeline('Another book', { title: 'Timeline', content_markdown: '1910 • June A 1912 • May B' }, 0);
assert.equal(other?.total, 2);
assert.equal(other?.personalLabel, undefined);
assert.equal(other?.glossary.length, 0);
