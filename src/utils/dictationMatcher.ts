export interface DictationWordSlot {
  index: number;
  originalWord: string;
  normalizedTokens: string[];
  matched: boolean;
}

export interface DictationMatchResult {
  slots: DictationWordSlot[];
  matchedCount: number;
  totalWords: number;
  allMatched: boolean;
}

const EQUIVALENT_WORDS: Record<string, string> = {
  ok: 'okay',
  colour: 'color',
  colours: 'colors',
  favourite: 'favorite',
  favour: 'favor',
  centre: 'center',
  theatre: 'theater',
  organise: 'organize',
  organised: 'organized',
  realise: 'realize',
  travelling: 'traveling',
  cancelled: 'canceled',
  programme: 'program',
  checkup: 'check-up',
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
  twenty: '20',
  thirty: '30',
  forty: '40',
  fifty: '50',
};

const CONTRACTION_EXPANSIONS: Record<string, string[]> = {
  "i'm": ['i', 'am'],
  "i'll": ['i', 'will'],
  "i've": ['i', 'have'],
  "i'd": ['i', 'would'],
  "you're": ['you', 'are'],
  "you'll": ['you', 'will'],
  "you've": ['you', 'have'],
  "you'd": ['you', 'would'],
  "we're": ['we', 'are'],
  "we'll": ['we', 'will'],
  "we've": ['we', 'have'],
  "we'd": ['we', 'would'],
  "they're": ['they', 'are'],
  "they'll": ['they', 'will'],
  "they've": ['they', 'have'],
  "they'd": ['they', 'would'],
  "he's": ['he', 'is'],
  "she's": ['she', 'is'],
  "it's": ['it', 'is'],
  "that's": ['that', 'is'],
  "there's": ['there', 'is'],
  "here's": ['here', 'is'],
  "what's": ['what', 'is'],
  "who's": ['who', 'is'],
  "where's": ['where', 'is'],
  "when's": ['when', 'is'],
  "how's": ['how', 'is'],
  "let's": ['let', 'us'],
  "isn't": ['is', 'not'],
  "aren't": ['are', 'not'],
  "wasn't": ['was', 'not'],
  "weren't": ['were', 'not'],
  "don't": ['do', 'not'],
  "doesn't": ['does', 'not'],
  "didn't": ['did', 'not'],
  "won't": ['will', 'not'],
  "wouldn't": ['would', 'not'],
  "can't": ['can', 'not'],
  cannot: ['can', 'not'],
  "couldn't": ['could', 'not'],
  "shouldn't": ['should', 'not'],
  "haven't": ['have', 'not'],
  "hasn't": ['has', 'not'],
  "hadn't": ['had', 'not'],
  "mustn't": ['must', 'not'],
  "needn't": ['need', 'not'],
};

function cleanTokenRaw(raw: string): string {
  return raw
    .replace(/[’‘`]/g, "'")
    .toLowerCase()
    .replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
}

function expandToComparableAtoms(rawToken: string): string[] {
  const cleaned = cleanTokenRaw(rawToken);
  if (!cleaned) return [];
  const expanded = CONTRACTION_EXPANSIONS[cleaned];
  if (expanded) return expanded;

  // Hyphenated words -> keep joined and split variants cleanly via base form
  const strippedHyphen = cleaned.replace(/-/g, '');
  const mapped = EQUIVALENT_WORDS[strippedHyphen] ?? EQUIVALENT_WORDS[cleaned] ?? cleaned;
  return [mapped];
}

export function tokenizeDictationTarget(sentence: string): string[] {
  return (sentence ?? '')
    .trim()
    .split(/\s+/)
    .filter((w) => cleanTokenRaw(w).length > 0);
}

function normalizeStudentStream(typed: string): string[] {
  const rawWords = (typed ?? '').trim().split(/\s+/).filter(Boolean);
  const atoms: string[] = [];
  for (const w of rawWords) {
    // Handle hyphenated student input seamlessly by decomposing when needed
    const subParts = cleanTokenRaw(w).includes('-')
      ? cleanTokenRaw(w).split('-').filter(Boolean)
      : [w];
    for (const part of subParts) {
      atoms.push(...expandToComparableAtoms(part));
    }
  }
  return atoms;
}

/**
 * Computes maximum hinted word count allowed so students cannot abuse 1-word hints
 * beyond the target hint ratio (default <= 25%).
 */
export function computeAllowedHintLimit(
  totalWords: number,
  maxHintRatio = 0.25,
  isCleanRetry = false
): number {
  if (totalWords <= 0) return 0;
  if (isCleanRetry) {
    return totalWords >= 10 ? 1 : 0;
  }
  if (totalWords <= 2) return 0;
  if (totalWords <= 5) return 1;
  if (totalWords <= 11) {
    return Math.min(2, Math.max(1, Math.floor(totalWords * maxHintRatio)));
  }
  return Math.min(3, Math.max(2, Math.floor(totalWords * maxHintRatio)));
}

/**
 * Aligns student's typed dictation sentence against the target sentence word-by-word
 * supporting contractions ("I'm" == "I am"), punctuation forgiveness, and hinted word slots.
 */
export function matchDictationSentence(
  targetSentence: string,
  studentTyped: string,
  revealedHintIndices?: ReadonlySet<number>
): DictationMatchResult {
  const targetWords = tokenizeDictationTarget(targetSentence);
  if (targetWords.length === 0) {
    return { slots: [], matchedCount: 0, totalWords: 0, allMatched: true };
  }

  const slotData = targetWords.map((word, index) => {
    const rawClean = cleanTokenRaw(word);
    const subParts = rawClean.includes('-')
      ? rawClean.split('-').filter(Boolean)
      : [word];
    const normalizedTokens: string[] = [];
    for (const part of subParts) {
      normalizedTokens.push(...expandToComparableAtoms(part));
    }
    return {
      index,
      originalWord: word,
      normalizedTokens,
    };
  });

  // Flatten target atom stream with pointer back to target slot index
  const targetAtoms: { atom: string; slotIndex: number }[] = [];
  slotData.forEach((slot) => {
    slot.normalizedTokens.forEach((atom) => {
      targetAtoms.push({ atom, slotIndex: slot.index });
    });
  });

  const typedAtoms = normalizeStudentStream(studentTyped);

  // LCS DP table between targetAtoms (M) and typedAtoms (N)
  const m = targetAtoms.length;
  const n = typedAtoms.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (targetAtoms[i - 1].atom === typedAtoms[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  const matchedAtomPositions = new Set<number>();
  let i = m;
  let j = n;
  while (i > 0 && j > 0) {
    if (targetAtoms[i - 1].atom === typedAtoms[j - 1]) {
      matchedAtomPositions.add(i - 1);
      i--;
      j--;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i--;
    } else {
      j--;
    }
  }

  // Group matched atoms per slot index
  const atomCursorBySlot = new Map<number, number[]>();
  targetAtoms.forEach((tAtom, pos) => {
    const arr = atomCursorBySlot.get(tAtom.slotIndex) ?? [];
    arr.push(pos);
    atomCursorBySlot.set(tAtom.slotIndex, arr);
  });

  const slots: DictationWordSlot[] = slotData.map((slot) => {
    const positions = atomCursorBySlot.get(slot.index) ?? [];
    const matchedAllAtoms =
      positions.length > 0 &&
      positions.every((pos) => matchedAtomPositions.has(pos));
    const isHinted = revealedHintIndices?.has(slot.index) ?? false;
    return {
      index: slot.index,
      originalWord: slot.originalWord,
      normalizedTokens: slot.normalizedTokens,
      matched: matchedAllAtoms || isHinted,
    };
  });

  const matchedCount = slots.filter((s) => s.matched).length;
  return {
    slots,
    matchedCount,
    totalWords: slots.length,
    allMatched: slots.length > 0 && matchedCount === slots.length,
  };
}
