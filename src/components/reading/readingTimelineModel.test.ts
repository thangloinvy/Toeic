import assert from 'node:assert/strict';
import type { ReadingActivityRecord } from '../../types/reading';
import { moveEvent, timelineFeedback, timelineOrder, usesReadingTimeline } from './readingTimelineModel';
import { evaluateReadingActivity } from '../../utils/readingEngine';

const ids = ['a','b','c','d','e','f'];
const key = ['e','c','f','b','d','a'];
const items = ids.map(id => ({ id, text: 'Event ' + id }));
const activity: ReadingActivityRecord = {
  id: 'order', section_id: 'story', sort_order: 1, activity_type: 'ordering',
  grading_mode: 'auto', instruction: 'Put sentences a–f in the correct order.', payload: { items }, answer_key: key,
};
assert.ok(usesReadingTimeline(activity));
assert.ok(usesReadingTimeline({ ...activity, instruction: 'Number the places in story order.' }));
assert.ok(!usesReadingTimeline({ ...activity, instruction: 'Put their conversation in the right order.' }));
assert.ok(!usesReadingTimeline({ ...activity, grading_mode: 'opinion_only' }));
assert.ok(!usesReadingTimeline({ ...activity, payload: { items, top_label: 'Dear Fred,' } }));
assert.ok(!usesReadingTimeline({ ...activity, payload: { items: items.map(i => ({ ...i, image_url: 'picture' })) } }));
for (const invalid of [undefined, null, [], ['a','b'], ['a','b','c','d','e','e'], ['a','b','c','d','e','x']]) {
  assert.equal(timelineOrder(ids, invalid), undefined);
}
assert.deepEqual(timelineOrder(ids,key),key);
const swap = moveEvent(key, 0, 1);
assert.deepEqual(swap, ['c','e','f','b','d','a']);
assert.deepEqual(key, ['e','c','f','b','d','a']);
assert.equal(evaluateReadingActivity(activity, swap).score, 4);
assert.match(timelineFeedback(swap,key), /4\/6.*1 và 2/);
assert.match(timelineFeedback(key,key), /đúng cả 6/);
assert.match(timelineFeedback(moveEvent(key,1,5), key), /1\/6.*gợi ý/);
assert.deepEqual(moveEvent(moveEvent(key,0,5),5,0),key);
assert.equal(moveEvent(key,0,-1),key);
assert.equal(moveEvent(key,5,6),key);
