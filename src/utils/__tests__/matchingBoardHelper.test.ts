import assert from 'node:assert/strict';
import {
  commitMatchingPair,
  findNextUnpairedLeftId,
  normalizeMatchingAnswerMap,
  normalizeMatchingItems,
  parseReadingMatchTileToken,
  resolveRightItemId,
  unpairByRightId,
} from '../matchingBoardHelper';

// 1. Defensive item normalization
const lefts = normalizeMatchingItems(
  [
    { id: '1', text: 'earl' },
    { id: '2', text: 'merchants' },
    { id: '', text: 'staff' },
  ],
  'left'
);
assert.deepEqual(
  lefts.map((x) => x.id),
  ['1', '2', '3']
);

const rights = normalizeMatchingItems(
  [
    { id: 'a', text: 'nobleman' },
    { id: 'b', text: 'people who sell things' },
    { id: 'c', text: 'a big wooden stick' },
  ],
  'right'
);
assert.equal(resolveRightItemId('B', rights), 'b');
assert.equal(resolveRightItemId(' (c). ', rights), 'c');

// 2. Normalized answer map resolves casing differences
const normKey = normalizeMatchingAnswerMap(
  { '1.': 'A', '2': 'B', '3': 'c' },
  lefts,
  rights
);
assert.deepEqual(normKey, { '1': 'a', '2': 'b', '3': 'c' });

// 3. 1-to-1 pair commit cleanly moves right item from old left item to new left item
let pairs: Record<string, string> = {};
pairs = commitMatchingPair(pairs, '1', 'b', lefts, rights);
assert.deepEqual(pairs, { '1': 'b' });

pairs = commitMatchingPair(pairs, '2', 'b', lefts, rights);
assert.deepEqual(pairs, { '2': 'b' });

// 4. Shared pool (left > right) preserves other pairings
const smallRights = rights.slice(0, 2);
let sharedPairs = commitMatchingPair({}, '1', 'a', lefts, smallRights);
sharedPairs = commitMatchingPair(sharedPairs, '2', 'a', lefts, smallRights);
assert.deepEqual(sharedPairs, { '1': 'a', '2': 'a' });

// 5. Unpair by right ID clears all matching entries
assert.deepEqual(unpairByRightId(sharedPairs, 'a'), {});

// 6. Next unpaired left discovery wraps around cleanly
assert.equal(findNextUnpairedLeftId(lefts, { '1': 'a', '2': 'b' }, '1'), '3');
assert.equal(findNextUnpairedLeftId(lefts, { '1': 'a', '3': 'c' }, '3'), '2');
assert.equal(
  findNextUnpairedLeftId(lefts, { '1': 'a', '2': 'b', '3': 'c' }, '1'),
  null
);

// 7. Token parser supports arbitrary IDs containing colons or underscores
assert.deepEqual(parseReadingMatchTileToken('L:item_1'), {
  side: 'left',
  id: 'item_1',
});
assert.deepEqual(parseReadingMatchTileToken('R:opt:a'), {
  side: 'right',
  id: 'opt:a',
});

console.log('✓ matchingBoardHelper.test.ts: All assertions passed!');
