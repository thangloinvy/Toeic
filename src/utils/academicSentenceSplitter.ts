export interface AcademicSentenceParagraph {
  paragraphIndex: number;
  sentences: string[];
}

const PROTECTED_ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'sr',
  'jr',
  'st',
  'rev',
  'hon',
  'gen',
  'col',
  'lt',
  'sgt',
  'capt',
  'fig',
  'no',
  'ch',
  'vol',
  'ed',
  'est',
  'approx',
  'inc',
  'ltd',
  'corp',
  'co',
  'dept',
  'vs',
  'etc',
  'eg',
  'ie',
  'e.g',
  'i.e',
  'u.s',
  'u.s.a',
  'u.k',
  'u.n',
  'e.u',
  'p',
  'pp',
]);

function hashTokenMatch(beforeSlice: string): boolean {
  const trimmed = beforeSlice.trimEnd();
  if (!trimmed) return true;

  // Protected multi-dot acronyms like U.S. / U.K. / e.g. / i.e.
  const tailDotChain = trimmed.match(/([A-Za-z](?:\.[A-Za-z])+)\.$/);
  if (tailDotChain) return true;

  // Single uppercase initial (e.g., "J. Smith")
  if (/\b[A-Z]\.$/.test(trimmed)) return true;

  // Known abbreviation word ending with a period
  const wordMatch = trimmed.match(/([A-Za-z.]+)\.$/);
  if (wordMatch) {
    const clean = wordMatch[1].toLowerCase();
    if (PROTECTED_ABBREVIATIONS.has(clean)) return true;
  }

  return false;
}

/**
 * Splits academic IELTS / THPT QG / TOEIC English passages into paragraphs and
 * sentences without false breaks inside abbreviations (Mr., Dr., U.S., e.g.),
 * decimals (6.5, 3.14), or exam markers ([I], [II], (1)).
 */
export function splitAcademicSentences(
  rawText: string
): AcademicSentenceParagraph[] {
  if (!rawText || !rawText.trim()) return [];

  const paragraphs = rawText
    .replace(/\r\n/g, '\n')
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  return paragraphs.map((paragraph, paragraphIndex) => {
    const sentences: string[] = [];
    let start = 0;

    for (let i = 0; i < paragraph.length; i++) {
      const ch = paragraph[i];
      if (ch !== '.' && ch !== '!' && ch !== '?') continue;

      const nextCh = paragraph[i + 1] ?? '';
      const prevCh = paragraph[i - 1] ?? '';

      // Protect decimal numbers like 6.5 or 3.14
      if (ch === '.' && /\d/.test(prevCh) && /\d/.test(nextCh)) {
        continue;
      }

      // Advance past closing quotes/parentheses/brackets right after sentence punctuation
      let endIdx = i + 1;
      while (
        endIdx < paragraph.length &&
        /["'”’)\]]/.test(paragraph[endIdx])
      ) {
        endIdx++;
      }

      // Skip consecutive punctuation (... or ?!)
      if (endIdx < paragraph.length && /[.!?]/.test(paragraph[endIdx])) {
        continue;
      }

      // Must be end of string or followed by whitespace
      if (endIdx < paragraph.length && !/\s/.test(paragraph[endIdx])) {
        continue;
      }

      // Check abbreviation protection when period
      if (ch === '.') {
        const upToDot = paragraph.slice(start, i + 1);
        if (hashTokenMatch(upToDot)) {
          continue;
        }
      }

      // Look ahead at next token to avoid splitting inside lowercase continuation
      // or right after standalone exam gap tags like "[I]" or "(1)"
      const afterSpace = paragraph.slice(endIdx).trimStart();
      if (afterSpace && /^[a-z]/.test(afterSpace) && ch === '.') {
        // e.g. abbreviation fallback
        const segmentTail = paragraph.slice(Math.max(start, i - 10), i + 1);
        if (/\b[A-Za-z]{1,4}\.$/.test(segmentTail)) {
          continue;
        }
      }

      const candidate = paragraph.slice(start, endIdx).trim();
      if (candidate) {
        sentences.push(candidate);
      }
      start = endIdx;
      while (start < paragraph.length && /\s/.test(paragraph[start])) {
        start++;
      }
      i = Math.max(i, start - 1);
    }

    const tail = paragraph.slice(start).trim();
    if (tail) {
      sentences.push(tail);
    }

    return {
      paragraphIndex,
      sentences: sentences.length > 0 ? sentences : [paragraph],
    };
  });
}
