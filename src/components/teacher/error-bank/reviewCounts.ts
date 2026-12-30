import type { ErrorBankRecord } from '../../../types';

type ReviewItem = Pick<ErrorBankRecord, 'id' | 'tag_verified' | 'error_tags' | 'auto_confidence'>;

export function countReviewItems(items: readonly ReviewItem[]) {
  let pendingReviewCount = 0;
  let lowConfidenceCount = 0;
  let untaggedCount = 0;
  const highConfidenceUnverifiedIds: string[] = [];
  for (const item of items) {
    const hasTags = (item.error_tags ?? []).length > 0;
    if (!hasTags) untaggedCount++;
    if (item.tag_verified) continue;
    pendingReviewCount++;
    const confidence = Number(item.auto_confidence ?? 0);
    if (!hasTags || confidence < 0.65) lowConfidenceCount++;
    if (hasTags && confidence >= 0.85) highConfidenceUnverifiedIds.push(item.id);
  }
  return { pendingReviewCount, lowConfidenceCount, highConfidenceUnverifiedIds, untaggedCount };
}
