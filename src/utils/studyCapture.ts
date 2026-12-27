import { stripAlignmentMarkers, type ParaphraseMapping } from './paraphraseAlignmentEngine';
import { cleanSelectedWord } from './vocabSelection';

export function anonymize(text: string, privateTerms: readonly string[] = []) {
  let value = text
    .replace(/\b[\w.%+-]+@[\w.-]+\.[A-Z]{2,}\b/gi, '[đã ẩn email]')
    .replace(/\+?\d(?:[ .()-]*\d){8,14}/g, '[đã ẩn số liên hệ]');
  for (const name of privateTerms) {
    if (!name.trim()) continue;
    const escaped = name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const standalone = new RegExp(`(?<![\\p{L}\\p{M}])${escaped}(?![\\p{L}\\p{M}])`, 'giu');
    value = value.replace(standalone, '[đã ẩn tên]');
  }
  return value;
}

export const wordKey = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

export function appendDistinct(current: string, addition: string, separator: string) {
  const part = addition.trim();
  if (!part || wordKey(current) === wordKey(part) || current.split(separator).some(line => wordKey(line) === wordKey(part))) return current;
  return current.trim() ? current.trim() + separator + part : part;
}

// Suggest only the changed span when the correction has a shared prefix or suffix.
export function correctedPhrases(source: string, target: string, selection = '') {
  const left = source.trim().split(/\s+/);
  const right = target.trim().split(/\s+/);
  let start = 0;
  let end = 0;
  const limit = Math.min(left.length, right.length);
  while (start < limit && wordKey(left[start]) === wordKey(right[start])) start++;
  while (end < limit - start && wordKey(left[left.length - end - 1]) === wordKey(right[right.length - end - 1])) end++;
  const a = cleanSelectedWord(left.slice(start, left.length - end).join(' '));
  const b = cleanSelectedWord(right.slice(start, right.length - end).join(' '));
  const selected = cleanSelectedWord(selection);
  const matched = (start || end) && a && b && wordKey(a) !== wordKey(b) &&
    (!selected || wordKey(selected) === wordKey(a)) && Math.max(a.length, b.length) <= 100;
  return { source: selected || (matched ? a : ''), target: matched ? b : '' };
}

export function paraphraseDraft(pair: ParaphraseMapping) {
  return {
    word: pair.source_phrase,
    meaning: pair.target_phrase,
    example_sentence: stripAlignmentMarkers(pair.source_context_sentence),
    source_label: ['Paraphrase', pair.source_exam_ref].filter(Boolean).join(' · '),
  };
}
