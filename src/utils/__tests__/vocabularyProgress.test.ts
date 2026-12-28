import assert from 'node:assert/strict';
import { nextVocabularyBand, summarizeVocabulary, VOCABULARY_BANDS } from '../vocabularyProgress';

const day = { startDate: '2026-12-08', endDate: '2026-12-08' };
const now = Date.parse('2026-12-14T15:00:00Z');
const startCard = { word: 'Follow up', mastery_level: 2, created_at: '2026-12-07T17:00:00Z' };
assert.deepEqual(summarizeVocabulary([], day, now), {
  total: 0, mastered: 0, added: 0, distinctTerms: 0,
});
assert.deepEqual(summarizeVocabulary([
  startCard,
  { word: '  FOLLOW   UP ', mastery_level: 1, created_at: '2026-12-07T16:59:59Z' },
  { word: 'work', mastery_level: 0, created_at: '2026-12-08T16:59:59.999Z', status: 'approved' },
  { word: 'worked', mastery_level: 5, created_at: '2026-12-08T17:00:00Z' },
  { word: 'budget', mastery_level: 0, created_at: 'invalid' },
  { ...startCard, word: 'pending', status: 'pending' },
  { ...startCard, word: 'rejected', status: 'rejected' },
], day, now), { total: 5, mastered: 2, added: 2, distinctTerms: 4 });
assert.equal(summarizeVocabulary([startCard], day, Date.parse(startCard.created_at) - 1).added, 0);

assert.deepEqual(VOCABULARY_BANDS.map((band) => band.level), ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
assert.equal(nextVocabularyBand(' a2+ ')?.level, 'B1');
assert.equal(nextVocabularyBand('A2 / B1')?.level, 'B1');
assert.equal(nextVocabularyBand('A2/C1'), undefined);
assert.equal(nextVocabularyBand('C1')?.level, 'C2');
assert.equal(nextVocabularyBand('C2'), undefined);
assert.equal(nextVocabularyBand('A1 → B2'), undefined);
assert.equal(nextVocabularyBand(null), undefined);
