import assert from 'node:assert/strict';
import type { ReadingActivityRecord } from '../../types/reading';
import {
  commitMatchingPair,
  detectMatchingUpgradeFromActivity,
  extractMatchingPairsFromLines,
  findNextUnpairedLeftId,
  normalizeMatchingAnswerMap,
  normalizeMatchingItems,
  parseReadingMatchTileToken,
  resolveRightItemId,
  unpairByRightId,
} from '../matchingBoardHelper';
import { parseReadingBulkInput } from '../readingBulkParser';
import type { MatchingPayload } from '../../types/reading';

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

// 8. MinerU dotless interleaved Matching extractor (Robin Hood fixture)
const robinHoodExtracted = extractMatchingPairsFromLines(
  [
    '1 outlaw',
    'A criminal',
    '2 greedy',
    'B wanting more and more',
    '3 earl',
    'C people who sell things to others',
    '4 merchants',
    'D people who are not free',
    '5 staff',
    '6 stream',
    'E a big wooden stick',
    '7 cave',
    'F a large hole in the side of a hill',
    'G when you want to have more and more, and you never share anything',
  ],
  'Match the words with their meanings.'
);
assert.ok(robinHoodExtracted);
assert.equal(robinHoodExtracted.leftItems.length, 7);
assert.equal(robinHoodExtracted.rightItems.length, 7);
assert.equal(robinHoodExtracted.leftItems[2].id, '3');
assert.equal(robinHoodExtracted.leftItems[2].text, 'earl');
assert.equal(robinHoodExtracted.rightItems[2].id, 'c');
assert.equal(robinHoodExtracted.rightItems[2].text, 'people who sell things to others');

// 9. Markdown table matching extraction
const tableExtracted = extractMatchingPairsFromLines(
  [
    '| 1. outlaw | A. a criminal hiding from the law |',
    '| 2. sheriff | B. an officer of the king |',
  ],
  'Vocabulary'
);
assert.ok(tableExtracted);
assert.equal(tableExtracted.leftItems.length, 2);
assert.equal(tableExtracted.rightItems.length, 2);

// 10. Normal comprehension short_answer questions must NOT false-positive as matching
const normalProseQs: ReadingActivityRecord = {
  id: 'act-normal',
  section_id: 'sec-1',
  sort_order: 1,
  title: 'Reading comprehension',
  instruction: 'Answer the questions below.',
  activity_type: 'short_answer',
  grading_mode: 'teacher_review',
  payload: {
    questions: [
      { id: '1', prompt: '1. Where did Robin Hood hide from the Sheriff?' },
      { id: '2', prompt: '2. Why did the poor people love Robin Hood?' },
    ],
  },
  answer_key: null,
};
assert.equal(detectMatchingUpgradeFromActivity(normalProseQs), null);

// 11. Legacy misclassified short_answer matching activity IS detected & upgraded cleanly
const legacyMatchingAsShortAnswer: ReadingActivityRecord = {
  id: 'act-legacy-match',
  section_id: 'sec-1',
  sort_order: 2,
  title: '1 VOCABULARY',
  instruction: 'Match the words with the correct definitions.',
  activity_type: 'short_answer',
  grading_mode: 'teacher_review',
  payload: {
    questions: [
      { id: '1', prompt: '3 earl' },
      { id: '2', prompt: 'C people who sell things to others' },
      { id: '3', prompt: '4 merchants' },
      { id: '4', prompt: 'D a nobleman' },
    ],
  },
  answer_key: null,
};
const upgraded = detectMatchingUpgradeFromActivity(legacyMatchingAsShortAnswer);
assert.ok(upgraded);
assert.equal(upgraded.payload.left_items.length, 2);
assert.equal(upgraded.payload.right_items.length, 2);
assert.equal(upgraded.payload.left_items[0].text, 'earl');
assert.equal(upgraded.payload.right_items[1].text, 'a nobleman');

// 12. End-to-end parseReadingBulkInput recognizes MinerU dotless matching as activity_type: 'matching'
const parsedBook = parseReadingBulkInput(`## Think Ahead
### 1 Match the words with their meanings.
1 outlaw
A criminal
2 greedy
B wanting more and more
3 earl
C a nobleman
`);
assert.equal(parsedBook.sections.length, 1);
const parsedAct = parsedBook.sections[0].activities[0];
assert.equal(parsedAct.activity_type, 'matching');
const parsedMatchPayload = parsedAct.payload as MatchingPayload;
assert.equal(parsedMatchPayload.left_items.length, 3);
assert.equal(parsedMatchPayload.right_items.length, 3);
assert.equal(parsedMatchPayload.left_items[2].text, 'earl');
assert.equal(parsedMatchPayload.right_items[0].text, 'criminal');

console.log('✓ matchingBoardHelper.test.ts: All assertions passed!');
