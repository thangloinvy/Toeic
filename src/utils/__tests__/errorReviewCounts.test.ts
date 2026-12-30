import assert from 'node:assert/strict';
import { countReviewItems } from '../../components/teacher/error-bank/reviewCounts';

const cases = [0.64, 0.65, 0.84, 0.85, 0.98, 0.99, 1].map((auto_confidence, i) => ({
  id: String(i),
  auto_confidence,
  tag_verified: i >= 5,
  error_tags: i === 4 || i === 5 ? [] : ['p1_wrong_action_gesture' as const],
}));
assert.deepEqual(countReviewItems(cases), {
  pendingReviewCount: 5, lowConfidenceCount: 2, highConfidenceUnverifiedIds: ['3'], untaggedCount: 2,
});
assert.deepEqual(countReviewItems([]), {
  pendingReviewCount: 0, lowConfidenceCount: 0, highConfidenceUnverifiedIds: [], untaggedCount: 0,
});
