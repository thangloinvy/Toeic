/**
 * Zero-cost deterministic English morphological lemmatizer for Extensive Reading
 * SRS card matching & dictionary fallback. Runs 100% client-side with zero LLM cost.
 */

const IRREGULAR_LEMMAS: Record<string, string> = {
  // Common irregular verbs
  am: 'be',
  is: 'be',
  are: 'be',
  was: 'be',
  were: 'be',
  been: 'be',
  being: 'be',
  has: 'have',
  had: 'have',
  having: 'have',
  does: 'do',
  did: 'do',
  done: 'do',
  went: 'go',
  gone: 'go',
  goes: 'go',
  came: 'come',
  saw: 'see',
  seen: 'see',
  took: 'take',
  taken: 'take',
  gave: 'give',
  given: 'give',
  got: 'get',
  gotten: 'get',
  made: 'make',
  said: 'say',
  told: 'tell',
  found: 'find',
  thought: 'think',
  brought: 'bring',
  bought: 'buy',
  caught: 'catch',
  taught: 'teach',
  fought: 'fight',
  sought: 'seek',
  wrote: 'write',
  written: 'write',
  spoke: 'speak',
  spoken: 'speak',
  broke: 'break',
  broken: 'break',
  chose: 'choose',
  chosen: 'choose',
  drove: 'drive',
  driven: 'drive',
  rode: 'ride',
  ridden: 'ride',
  rose: 'rise',
  risen: 'rise',
  fell: 'fall',
  fallen: 'fall',
  felt: 'feel',
  kept: 'keep',
  left: 'leave',
  lost: 'lose',
  met: 'meet',
  paid: 'pay',
  put: 'put',
  ran: 'run',
  running: 'run',
  sent: 'send',
  spent: 'spend',
  built: 'build',
  held: 'hold',
  heard: 'hear',
  knew: 'know',
  known: 'know',
  grew: 'grow',
  grown: 'grow',
  drew: 'draw',
  drawn: 'draw',
  flew: 'fly',
  flown: 'fly',
  threw: 'throw',
  thrown: 'throw',
  began: 'begin',
  begun: 'begin',
  drank: 'drink',
  drunk: 'drink',
  sang: 'sing',
  sung: 'sing',
  swam: 'swim',
  swum: 'swim',
  understood: 'understand',
  stood: 'stand',
  sold: 'sell',
  won: 'win',
  sat: 'sit',
  slept: 'sleep',
  wore: 'wear',
  worn: 'wear',
  forgave: 'forgive',
  forgiven: 'forgive',
  forgot: 'forget',
  forgotten: 'forget',
  hid: 'hide',
  hidden: 'hide',
  led: 'lead',
  meant: 'mean',
  lit: 'light',
  shut: 'shut',
  spread: 'spread',
  // Common irregular nouns & comparatives
  children: 'child',
  men: 'man',
  women: 'woman',
  people: 'person',
  feet: 'foot',
  teeth: 'tooth',
  mice: 'mouse',
  geese: 'goose',
  analyses: 'analysis',
  crises: 'crisis',
  theses: 'thesis',
  criteria: 'criterion',
  phenomena: 'phenomenon',
  data: 'datum',
  indices: 'index',
  appendices: 'appendix',
  better: 'good',
  best: 'good',
  worse: 'bad',
  worst: 'bad',
  further: 'far',
  furthest: 'far',
  farther: 'far',
  farthest: 'far',
};

const DOUBLE_CONSONANT_RE = /([bcdfghjklmnpqrstvwxz])\1$/;

function cleanToken(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/^[“"'‘’.,!?;:()\[\]{}<>]+|[”"'‘’.,!?;:()\[\]{}<>]+$/g, '')
    .replace(/(?:'s|’s)$/i, '')
    .trim();
}

function generateSingleWordCandidates(word: string): string[] {
  const clean = cleanToken(word);
  if (!clean) return [];

  const out: string[] = [];
  const push = (val: string) => {
    const v = val.trim().toLowerCase();
    if (v && v.length >= 2 && !out.includes(v)) {
      out.push(v);
    }
  };

  push(clean);

  const irregular = IRREGULAR_LEMMAS[clean];
  if (irregular) {
    push(irregular);
  }

  // -ies -> -y (studies -> study, policies -> policy)
  if (clean.length > 4 && clean.endsWith('ies')) {
    push(`${clean.slice(0, -3)}y`);
  }

  // -ied -> -y (studied -> study, applied -> apply)
  if (clean.length > 4 && clean.endsWith('ied')) {
    push(`${clean.slice(0, -3)}y`);
  }

  // -ves -> -f / -fe (wolves -> wolf, knives -> knife)
  if (clean.length > 4 && clean.endsWith('ves')) {
    push(`${clean.slice(0, -3)}f`);
    push(`${clean.slice(0, -3)}fe`);
  }

  // -ing (reimbursing -> reimburse, stopping -> stop, studying -> study)
  if (clean.length > 5 && clean.endsWith('ing')) {
    const stem = clean.slice(0, -3);
    if (DOUBLE_CONSONANT_RE.test(stem)) {
      push(stem.slice(0, -1));
    }
    push(stem);
    if (!stem.endsWith('e')) {
      push(`${stem}e`);
    }
    if (stem.endsWith('y')) {
      push(`${stem.slice(0, -1)}ie`);
    }
  }

  // -ed (reimbursed -> reimburse, stopped -> stop, scheduled -> schedule)
  if (clean.length > 4 && clean.endsWith('ed')) {
    const stem = clean.slice(0, -2);
    if (DOUBLE_CONSONANT_RE.test(stem)) {
      push(stem.slice(0, -1));
    }
    push(`${stem}e`);
    push(stem);
  }

  // -es (watches -> watch, boxes -> box, schedules -> schedule)
  if (clean.length > 4 && clean.endsWith('es')) {
    if (/(?:shes|ches|xes|zes|sses|oes)$/.test(clean)) {
      push(clean.slice(0, -2));
    }
    push(clean.slice(0, -1));
  }

  // -s (proposals -> proposal)
  if (clean.length > 3 && clean.endsWith('s') && !clean.endsWith('ss') && !clean.endsWith('us') && !clean.endsWith('is')) {
    push(clean.slice(0, -1));
  }

  // -er / -est (bigger -> big, fastest -> fast, easier -> easy)
  if (clean.length > 4 && clean.endsWith('ier')) {
    push(`${clean.slice(0, -3)}y`);
  } else if (clean.length > 4 && clean.endsWith('er')) {
    const stem = clean.slice(0, -2);
    if (DOUBLE_CONSONANT_RE.test(stem)) push(stem.slice(0, -1));
    push(stem);
    push(`${stem}e`);
  }
  if (clean.length > 5 && clean.endsWith('iest')) {
    push(`${clean.slice(0, -4)}y`);
  } else if (clean.length > 5 && clean.endsWith('est')) {
    const stem = clean.slice(0, -3);
    if (DOUBLE_CONSONANT_RE.test(stem)) push(stem.slice(0, -1));
    push(stem);
    push(`${stem}e`);
  }

  // -ly -> base adjective (rapidly -> rapid, easily -> easy)
  if (clean.length > 5 && clean.endsWith('ily')) {
    push(`${clean.slice(0, -3)}y`);
  } else if (clean.length > 4 && clean.endsWith('ly')) {
    push(clean.slice(0, -2));
  }

  return out;
}

/**
 * Generates ordered lowercase lemma candidates for a single English word or short phrase.
 */
export function generateEnglishLemmaCandidates(rawTerm: string): string[] {
  const normalized = String(rawTerm ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanPhrase = cleanToken(normalized);
  if (!cleanPhrase) return [];

  const tokens = cleanPhrase.split(/\s+/).filter(Boolean);
  if (tokens.length === 1) {
    return generateSingleWordCandidates(tokens[0]);
  }

  const out: string[] = [cleanPhrase];
  // Also try lemmatizing the first token (phrasal verbs: "looked up" -> "look up")
  // and last token (noun phrases: "annual proposals" -> "annual proposal")
  const firstCandidates = generateSingleWordCandidates(tokens[0]);
  for (const fc of firstCandidates.slice(1, 3)) {
    const joined = [fc, ...tokens.slice(1)].join(' ');
    if (!out.includes(joined)) out.push(joined);
  }
  const lastIdx = tokens.length - 1;
  const lastCandidates = generateSingleWordCandidates(tokens[lastIdx]);
  for (const lc of lastCandidates.slice(1, 3)) {
    const joined = [...tokens.slice(0, lastIdx), lc].join(' ');
    if (!out.includes(joined)) out.push(joined);
  }
  return out;
}

/**
 * Returns the most likely canonical English lemma for a single word or phrase.
 */
export function resolveCanonicalLemma(rawTerm: string): string {
  const candidates = generateEnglishLemmaCandidates(rawTerm);
  if (candidates.length === 0) return '';
  return candidates.length > 1 ? candidates[1] : candidates[0];
}
