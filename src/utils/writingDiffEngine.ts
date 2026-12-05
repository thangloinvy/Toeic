import type { WritingAnnotation, WritingFlaggedSentenceFix } from '../types';

export interface WordDiffToken {
  type: 'equal' | 'delete' | 'insert';
  value: string;
}

function tokenizeWordsAndSpaces(text: string): string[] {
  // Split into alternating words/punctuation tokens and whitespace so formatting stays intact
  return text.match(/\S+|\s+/g) ?? [];
}

/**
 * Pure TypeScript Word-level Longest Common Subsequence (LCS) diff.
 * Merges consecutive identical-type tokens cleanly for compact rendering.
 */
export function computeWordLevelDiff(
  originalText: string,
  revisedText: string
): WordDiffToken[] {
  const a = tokenizeWordsAndSpaces(originalText);
  const b = tokenizeWordsAndSpaces(revisedText);

  if (a.length === 0 && b.length === 0) return [];
  if (a.length === 0) return [{ type: 'insert', value: revisedText }];
  if (b.length === 0) return [{ type: 'delete', value: originalText }];

  // Guard quadratic blowup on extremely large inputs (> 2500 tokens) by diffing line-by-line first
  if (a.length * b.length > 1_200_000) {
    const aLines = originalText.split('\n');
    const bLines = revisedText.split('\n');
    const out: WordDiffToken[] = [];
    const maxLen = Math.max(aLines.length, bLines.length);
    for (let i = 0; i < maxLen; i++) {
      if (i > 0) out.push({ type: 'equal', value: '\n' });
      const la = aLines[i] ?? '';
      const lb = bLines[i] ?? '';
      if (la === lb) {
        if (la) out.push({ type: 'equal', value: la });
      } else {
        out.push(...computeWordLevelDiff(la, lb));
      }
    }
    return out;
  }

  const m = a.length;
  const n = b.length;
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const rawTokens: WordDiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      rawTokens.push({ type: 'equal', value: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rawTokens.push({ type: 'delete', value: a[i] });
      i++;
    } else {
      rawTokens.push({ type: 'insert', value: b[j] });
      j++;
    }
  }
  while (i < m) {
    rawTokens.push({ type: 'delete', value: a[i++] });
  }
  while (j < n) {
    rawTokens.push({ type: 'insert', value: b[j++] });
  }

  // Merge adjacent tokens of the same type
  const merged: WordDiffToken[] = [];
  for (const tok of rawTokens) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === tok.type) {
      prev.value += tok.value;
    } else {
      merged.push({ ...tok });
    }
  }

  return merged;
}

/**
 * Checks which `must_fix` teacher annotations were left untouched in Draft 2.
 */
export function checkUnresolvedAnnotations(
  annotations: readonly WritingAnnotation[],
  draft2Text: string,
  flaggedFixes?: readonly WritingFlaggedSentenceFix[] | null
): WritingAnnotation[] {
  const mustFixList = annotations.filter((a) => a.must_fix && a.selected_text.trim());
  if (mustFixList.length === 0) return [];

  const normDraft2 = draft2Text.toLowerCase().replace(/\s+/g, ' ').trim();
  const fixById = new Map((flaggedFixes ?? []).map((f) => [f.annotation_id, f]));

  return mustFixList.filter((ann) => {
    const fix = fixById.get(ann.id);
    if (fix) {
      const origNorm = ann.selected_text.toLowerCase().replace(/\s+/g, ' ').trim();
      const revNorm = fix.revised_text.toLowerCase().replace(/\s+/g, ' ').trim();
      // If revised text exists and differs from original, consider resolved
      return !revNorm || revNorm === origNorm;
    }
    if (!normDraft2) return true;
    const origNorm = ann.selected_text.toLowerCase().replace(/\s+/g, ' ').trim();
    return origNorm.length >= 4 && normDraft2.includes(origNorm);
  });
}
