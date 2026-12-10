export interface ReadingDictionaryLookupResult {
  word: string;
  phonetic: string;
  partOfSpeech: string;
  definitionEn: string;
  exampleSentence: string;
  source: 'dictionaryapi' | 'fallback';
}

const lookupCache = new Map<string, ReadingDictionaryLookupResult>();

/**
 * Strips leading/trailing punctuation and quotes from a selected word or short phrase.
 */
export function normalizeLookupTerm(rawText: string): string {
  return String(rawText ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[“"'‘’.,!?;:()\[\]{}<>]+|[”"'‘’.,!?;:()\[\]{}<>]+$/g, '')
    .trim();
}

/**
 * Finds the containing sentence around `selectedText` inside plain text when caller
 * did not capture a DOM sentence context.
 */
export function extractSentenceContextAroundSelection(
  fullText: string,
  selectedText: string
): string {
  const cleanTarget = normalizeLookupTerm(selectedText);
  if (!cleanTarget) return '';
  const source = String(fullText ?? '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!source) return cleanTarget;

  const lowerSource = source.toLowerCase();
  const idx = lowerSource.indexOf(cleanTarget.toLowerCase());
  if (idx === -1) return cleanTarget;

  const boundaries = ['.', '!', '?', '\n'];
  let start = 0;
  for (let i = idx - 1; i >= 0; i--) {
    if (boundaries.includes(source[i])) {
      start = i + 1;
      break;
    }
  }
  let end = source.length;
  for (let i = idx + cleanTarget.length; i < source.length; i++) {
    if (boundaries.includes(source[i])) {
      end = i + 1;
      break;
    }
  }
  const sentence = source.slice(start, end).trim();
  return sentence.length > 260 ? `${sentence.slice(0, 257).trim()}...` : sentence;
}

/**
 * Fetches IPA + first English definition & example from dictionaryapi.dev for single words,
 * falling back silently on phrases or offline failures.
 */
export async function lookupEnglishWordDefinition(
  rawWord: string
): Promise<ReadingDictionaryLookupResult> {
  const normalized = normalizeLookupTerm(rawWord);
  const cacheKey = normalized.toLowerCase();
  if (!normalized) {
    return {
      word: '',
      phonetic: '',
      partOfSpeech: '',
      definitionEn: '',
      exampleSentence: '',
      source: 'fallback',
    };
  }
  const cached = lookupCache.get(cacheKey);
  if (cached) return cached;

  const fallbackResult: ReadingDictionaryLookupResult = {
    word: normalized,
    phonetic: '',
    partOfSpeech: normalized.includes(' ') ? 'phrase' : '',
    definitionEn: '',
    exampleSentence: '',
    source: 'fallback',
  };

  // Only call dictionaryapi.dev for single words / hyphenated tokens
  if (/\s/.test(normalized) || normalized.length > 40) {
    lookupCache.set(cacheKey, fallbackResult);
    return fallbackResult;
  }

  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId =
      controller && typeof setTimeout !== 'undefined'
        ? setTimeout(() => controller.abort(), 3500)
        : null;
    const response = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(cacheKey)}`,
      controller ? { signal: controller.signal } : undefined
    );
    if (timeoutId) clearTimeout(timeoutId);
    if (!response.ok) {
      lookupCache.set(cacheKey, fallbackResult);
      return fallbackResult;
    }
    const payload = (await response.json()) as Array<{
      word?: string;
      phonetic?: string;
      phonetics?: Array<{ text?: string }>;
      meanings?: Array<{
        partOfSpeech?: string;
        definitions?: Array<{ definition?: string; example?: string }>;
      }>;
    }>;
    const first = Array.isArray(payload) ? payload[0] : undefined;
    if (!first) {
      lookupCache.set(cacheKey, fallbackResult);
      return fallbackResult;
    }

    const phonetic =
      first.phonetic?.trim() ||
      first.phonetics?.find((p) => Boolean(p?.text?.trim()))?.text?.trim() ||
      '';
    const firstMeaning = first.meanings?.find(
      (m) => Array.isArray(m.definitions) && m.definitions.length > 0
    );
    const pos = firstMeaning?.partOfSpeech?.trim() || '';
    const firstDef = firstMeaning?.definitions?.[0];
    const definitionEn = firstDef?.definition?.trim() || '';
    const exampleSentence =
      firstMeaning?.definitions?.find((d) => Boolean(d.example?.trim()))?.example?.trim() || '';

    const result: ReadingDictionaryLookupResult = {
      word: normalized,
      phonetic,
      partOfSpeech: pos,
      definitionEn,
      exampleSentence,
      source: definitionEn || phonetic ? 'dictionaryapi' : 'fallback',
    };
    lookupCache.set(cacheKey, result);
    return result;
  } catch {
    return fallbackResult;
  }
}
