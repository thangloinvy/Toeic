export const CLOZE_PLACEHOLDER = '[ _______ ]';

export type FlashcardRevealStep = 0 | 1 | 2 | 3;

export interface ClozeSegment {
  text: string;
  isTarget: boolean;
}

export interface ClozeMaskResult {
  maskedSentence: string;
  segments: ClozeSegment[];
  matched: boolean;
  matchedOriginalTexts: string[];
  matchedOriginalText: string;
}

export interface SplitExampleResult {
  englishSentence: string;
  vietnameseTranslation: string | null;
}

export interface WordDisplayAndPhonetic {
  displayWord: string;
  posLabel: string;
  ipa: string | null;
}

const VIETNAMESE_CHAR_REGEX =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

const IPA_REGEX = /\/([^/\n]{1,64})\//;

const PARTICLE_OR_PREPOSITION_SET = new Set([
  'up',
  'down',
  'in',
  'on',
  'off',
  'out',
  'over',
  'into',
  'for',
  'to',
  'of',
  'at',
  'by',
  'with',
  'from',
  'away',
  'back',
  'through',
  'after',
  'about',
  'around',
  'apart',
  'along',
  'aside',
  'upon',
  'onto',
  'under',
]);

// 110+ irregular verbs & TOEIC/IELTS high-frequency forms (base -> all inflected variants)
const IRREGULAR_VERB_GROUPS: string[][] = [
  ['be', 'am', 'is', 'are', 'was', 'were', 'been', 'being'],
  ['arise', 'arises', 'arose', 'arisen', 'arising'],
  ['awake', 'awakes', 'awoke', 'awoken', 'awaking'],
  ['bear', 'bears', 'bore', 'borne', 'born', 'bearing'],
  ['beat', 'beats', 'beaten', 'beating'],
  ['become', 'becomes', 'became', 'becoming'],
  ['begin', 'begins', 'began', 'begun', 'beginning'],
  ['bend', 'bends', 'bent', 'bending'],
  ['bet', 'bets', 'betted', 'betting'],
  ['bid', 'bids', 'bade', 'bidden', 'bidding'],
  ['bind', 'binds', 'bound', 'binding'],
  ['bite', 'bites', 'bit', 'bitten', 'biting'],
  ['bleed', 'bleeds', 'bled', 'bleeding'],
  ['blow', 'blows', 'blew', 'blown', 'blowing'],
  ['break', 'breaks', 'broke', 'broken', 'breaking'],
  ['breed', 'breeds', 'bred', 'breeding'],
  ['bring', 'brings', 'brought', 'bringing'],
  ['broadcast', 'broadcasts', 'broadcasted', 'broadcasting'],
  ['build', 'builds', 'built', 'building'],
  ['burn', 'burns', 'burnt', 'burned', 'burning'],
  ['burst', 'bursts', 'bursting'],
  ['buy', 'buys', 'bought', 'buying'],
  ['cast', 'casts', 'casting'],
  ['catch', 'catches', 'caught', 'catching'],
  ['choose', 'chooses', 'chose', 'chosen', 'choosing'],
  ['cling', 'clings', 'clung', 'clinging'],
  ['come', 'comes', 'came', 'coming'],
  ['cost', 'costs', 'costing'],
  ['creep', 'creeps', 'crept', 'creeping'],
  ['cut', 'cuts', 'cutting'],
  ['deal', 'deals', 'dealt', 'dealing'],
  ['dig', 'digs', 'dug', 'digging'],
  ['do', 'does', 'did', 'done', 'doing'],
  ['draw', 'draws', 'drew', 'drawn', 'drawing'],
  ['dream', 'dreams', 'dreamt', 'dreamed', 'dreaming'],
  ['drink', 'drinks', 'drank', 'drunk', 'drinking'],
  ['drive', 'drives', 'drove', 'driven', 'driving'],
  ['eat', 'eats', 'ate', 'eaten', 'eating'],
  ['fall', 'falls', 'fell', 'fallen', 'falling'],
  ['feed', 'feeds', 'fed', 'feeding'],
  ['feel', 'feels', 'felt', 'feeling'],
  ['fight', 'fights', 'fought', 'fighting'],
  ['find', 'finds', 'found', 'finding'],
  ['flee', 'flees', 'fled', 'fleeing'],
  ['fly', 'flies', 'flew', 'flown', 'flying'],
  ['forbid', 'forbids', 'forbade', 'forbidden', 'forbidding'],
  ['forecast', 'forecasts', 'forecasted', 'forecasting'],
  ['forget', 'forgets', 'forgot', 'forgotten', 'forgetting'],
  ['forgive', 'forgives', 'forgave', 'forgiven', 'forgiving'],
  ['freeze', 'freezes', 'froze', 'frozen', 'freezing'],
  ['get', 'gets', 'got', 'gotten', 'getting'],
  ['give', 'gives', 'gave', 'given', 'giving'],
  ['go', 'goes', 'went', 'gone', 'going'],
  ['grow', 'grows', 'grew', 'grown', 'growing'],
  ['hang', 'hangs', 'hung', 'hanged', 'hanging'],
  ['have', 'has', 'had', 'having'],
  ['hear', 'hears', 'heard', 'hearing'],
  ['hide', 'hides', 'hid', 'hidden', 'hiding'],
  ['hit', 'hits', 'hitting'],
  ['hold', 'holds', 'held', 'holding'],
  ['hurt', 'hurts', 'hurting'],
  ['keep', 'keeps', 'kept', 'keeping'],
  ['kneel', 'kneels', 'knelt', 'kneeled', 'kneeling'],
  ['know', 'knows', 'knew', 'known', 'knowing'],
  ['lay', 'lays', 'laid', 'laying'],
  ['lead', 'leads', 'led', 'leading'],
  ['lean', 'leans', 'leant', 'leaned', 'leaning'],
  ['leap', 'leaps', 'leapt', 'leaped', 'leaping'],
  ['learn', 'learns', 'learnt', 'learned', 'learning'],
  ['leave', 'leaves', 'left', 'leaving'],
  ['lend', 'lends', 'lent', 'lending'],
  ['let', 'lets', 'letting'],
  ['lie', 'lies', 'lay', 'lain', 'lying'],
  ['light', 'lights', 'lit', 'lighted', 'lighting'],
  ['lose', 'loses', 'lost', 'losing'],
  ['make', 'makes', 'made', 'making'],
  ['mean', 'means', 'meant', 'meaning'],
  ['meet', 'meets', 'met', 'meeting'],
  ['mislay', 'mislays', 'mislaid', 'mislaying'],
  ['mislead', 'misleads', 'misled', 'misleading'],
  ['misunderstand', 'misunderstands', 'misunderstood', 'misunderstanding'],
  ['overcome', 'overcomes', 'overcame', 'overcoming'],
  ['overdo', 'overdoes', 'overdid', 'overdone', 'overdoing'],
  ['overpay', 'overpays', 'overpaid', 'overpaying'],
  ['oversee', 'oversees', 'oversaw', 'overseen', 'overseeing'],
  ['overtake', 'overtakes', 'overtook', 'overtaken', 'overtaking'],
  ['pay', 'pays', 'paid', 'paying'],
  ['prove', 'proves', 'proved', 'proven', 'proving'],
  ['put', 'puts', 'putting'],
  ['quit', 'quits', 'quitted', 'quitting'],
  ['read', 'reads', 'reading'],
  ['rebuild', 'rebuilds', 'rebuilt', 'rebuilding'],
  ['repay', 'repays', 'repaid', 'repaying'],
  ['reset', 'resets', 'resetting'],
  ['rewrite', 'rewrites', 'rewrote', 'rewritten', 'rewriting'],
  ['ride', 'rides', 'rode', 'ridden', 'riding'],
  ['ring', 'rings', 'rang', 'rung', 'ringing'],
  ['rise', 'rises', 'rose', 'risen', 'rising'],
  ['run', 'runs', 'ran', 'running'],
  ['say', 'says', 'said', 'saying'],
  ['see', 'sees', 'saw', 'seen', 'seeing'],
  ['seek', 'seeks', 'sought', 'seeking'],
  ['sell', 'sells', 'sold', 'selling'],
  ['send', 'sends', 'sent', 'sending'],
  ['set', 'sets', 'setting'],
  ['shake', 'shakes', 'shook', 'shaken', 'shaking'],
  ['shine', 'shines', 'shone', 'shined', 'shining'],
  ['shoot', 'shoots', 'shot', 'shooting'],
  ['show', 'shows', 'showed', 'shown', 'showing'],
  ['shrink', 'shrinks', 'shrank', 'shrunk', 'shrinking'],
  ['shut', 'shuts', 'shutting'],
  ['sing', 'sings', 'sang', 'sung', 'singing'],
  ['sink', 'sinks', 'sank', 'sunk', 'sinking'],
  ['sit', 'sits', 'sat', 'sitting'],
  ['sleep', 'sleeps', 'slept', 'sleeping'],
  ['slide', 'slides', 'slid', 'sliding'],
  ['speak', 'speaks', 'spoke', 'spoken', 'speaking'],
  ['speed', 'speeds', 'sped', 'speeded', 'speeding'],
  ['spend', 'spends', 'spent', 'spending'],
  ['spin', 'spins', 'spun', 'spinning'],
  ['split', 'splits', 'splitting'],
  ['spoil', 'spoils', 'spoilt', 'spoiled', 'spoiling'],
  ['spread', 'spreads', 'spreading'],
  ['spring', 'springs', 'sprang', 'sprung', 'springing'],
  ['stand', 'stands', 'stood', 'standing'],
  ['steal', 'steals', 'stole', 'stolen', 'stealing'],
  ['stick', 'sticks', 'stuck', 'sticking'],
  ['strike', 'strikes', 'struck', 'stricken', 'striking'],
  ['strive', 'strives', 'strove', 'striven', 'striving'],
  ['swear', 'swears', 'swore', 'sworn', 'swearing'],
  ['sweep', 'sweeps', 'swept', 'sweeping'],
  ['swim', 'swims', 'swam', 'swum', 'swimming'],
  ['swing', 'swings', 'swung', 'swinging'],
  ['take', 'takes', 'took', 'taken', 'taking'],
  ['teach', 'teaches', 'taught', 'teaching'],
  ['tear', 'tears', 'tore', 'torn', 'tearing'],
  ['tell', 'tells', 'told', 'telling'],
  ['think', 'thinks', 'thought', 'thinking'],
  ['throw', 'throws', 'threw', 'thrown', 'throwing'],
  ['undergo', 'undergoes', 'underwent', 'undergone', 'undergoing'],
  ['understand', 'understands', 'understood', 'understanding'],
  ['undertake', 'undertakes', 'undertook', 'undertaken', 'undertaking'],
  ['undo', 'undoes', 'undid', 'undone', 'undoing'],
  ['uphold', 'upholds', 'upheld', 'upholding'],
  ['upset', 'upsets', 'upsetting'],
  ['wake', 'wakes', 'woke', 'woken', 'waking'],
  ['wear', 'wears', 'wore', 'worn', 'wearing'],
  ['weep', 'weeps', 'wept', 'weeping'],
  ['win', 'wins', 'won', 'winning'],
  ['wind', 'winds', 'wound', 'winding'],
  ['withdraw', 'withdraws', 'withdrew', 'withdrawn', 'withdrawing'],
  ['withhold', 'withholds', 'withheld', 'withholding'],
  ['withstand', 'withstands', 'withstood', 'withstanding'],
  ['write', 'writes', 'wrote', 'written', 'writing'],
];

const IRREGULAR_VARIANT_MAP = new Map<string, string[]>();
for (const group of IRREGULAR_VERB_GROUPS) {
  const normalizedGroup = Array.from(new Set(group.map((w) => w.toLowerCase())));
  for (const form of normalizedGroup) {
    const existing = IRREGULAR_VARIANT_MAP.get(form);
    if (existing) {
      IRREGULAR_VARIANT_MAP.set(form, Array.from(new Set([...existing, ...normalizedGroup])));
    } else {
      IRREGULAR_VARIANT_MAP.set(form, normalizedGroup);
    }
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Loại bỏ ký hiệu từ loại (n), (v), (adj), (phr.v) và phiên âm /.../ khỏi từ mục tiêu.
 */
export function cleanTargetVocabWord(rawWord: string): string {
  let clean = (rawWord ?? '').trim();
  if (!clean) return '';

  // Remove IPA /.../ and bracketed phonetic annotations [...]
  clean = clean.replace(/\/[^/\n]+\//g, ' ');
  clean = clean.replace(/\[[^\]\n]+\]/g, ' ');

  // Remove trailing/embedded parenthetical POS or grammar placeholders: (n), (v.), (adj), (phr.v), (plural), (sb/sth), etc.
  clean = clean.replace(
    /\((?:n|v|adj|adv|prep|conj|pron|det|phr\.?\s*(?:v|n|adj|adv)?|plural|pl|sing|sb|sth|someone|something|to\s+do\s+sth)[^)]*\)/gi,
    ' '
  );
  // Also strip any generic short parenthetical annotation at end like "(...)"
  clean = clean.replace(/\s*\([^)]{1,30}\)\s*$/g, ' ');

  return clean
    .replace(/\s+/g, ' ')
    .replace(/^[,;:\-–—\s]+|[,;:\-–—\s]+$/g, '')
    .trim();
}

/**
 * Tách sạch Từ hiển thị, Nhãn từ loại và Phiên âm IPA (có thể đang nằm lẫn trong word hoặc part_of_speech).
 */
export function extractWordDisplayAndPhonetic(
  rawWord: string,
  rawPos?: string | null
): WordDisplayAndPhonetic {
  const rawPosStr = (rawPos ?? '').trim();
  const rawWordStr = (rawWord ?? '').trim();

  const ipaFromWord = rawWordStr.match(IPA_REGEX)?.[0] ?? null;
  const ipaFromPos = rawPosStr.match(IPA_REGEX)?.[0] ?? null;
  const ipa = ipaFromPos || ipaFromWord || null;

  const posLabel = rawPosStr
    .replace(IPA_REGEX, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const cleanedWord = rawWordStr
    .replace(IPA_REGEX, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    displayWord: cleanedWord || cleanTargetVocabWord(rawWordStr) || rawWordStr,
    posLabel,
    ipa,
  };
}

/**
 * Gộp loại từ và IPA gọn vào cột `part_of_speech` sẵn có mà không cần tạo cột SQL mới.
 */
export function mergePosAndIpa(pos: string, ipa?: string | null): string {
  const cleanPos = (pos ?? '').replace(IPA_REGEX, ' ').replace(/\s+/g, ' ').trim();
  const cleanIpa = (ipa ?? '').trim();
  if (!cleanIpa) return cleanPos;
  const formattedIpa = cleanIpa.startsWith('/') && cleanIpa.endsWith('/') ? cleanIpa : `/${cleanIpa.replace(/^\/|\/$/g, '')}/`;
  return cleanPos ? `${cleanPos} ${formattedIpa}` : formattedIpa;
}

function stripTranslationPrefix(text: string): string {
  return text
    .trim()
    .replace(/^(?:→|->|=>|\/\/|\||[-–—•]+)\s*/, '')
    .replace(/^(?:Dịch(?:\s+nghĩa)?|Nghĩa(?:\s+câu)?|Tạm\s+dịch)\s*:\s*/i, '')
    .trim();
}

/**
 * Tách Câu ví dụ tiếng Anh và Bản dịch tiếng Việt nếu nằm chung chuỗi (\n, |, →, ->, //, hoặc ngoặc tròn cuối câu).
 */
export function splitExampleAndTranslation(rawExample: string): SplitExampleResult {
  const raw = (rawExample ?? '').trim();
  if (!raw) {
    return { englishSentence: '', vietnameseTranslation: null };
  }

  // 1) Multiline separation
  if (raw.includes('\n')) {
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length >= 2) {
      const enLines: string[] = [];
      const viLines: string[] = [];
      let seenVietnamese = false;
      for (const line of lines) {
        if (seenVietnamese || VIETNAMESE_CHAR_REGEX.test(line) || /^(?:→|->|=>|Dịch\s*:)/i.test(line)) {
          seenVietnamese = true;
          viLines.push(stripTranslationPrefix(line));
        } else {
          enLines.push(line);
        }
      }
      if (enLines.length > 0 && viLines.length > 0) {
        return {
          englishSentence: enLines.join(' ').trim(),
          vietnameseTranslation: viLines.join(' ').trim() || null,
        };
      }
    }
  }

  // 2) Explicit inline delimiters: |, →, ->, =>, //
  const delimiterMatch = raw.match(/^(.+?)\s*(?:\||→|->|=>|\/\/)\s*(.+)$/);
  if (delimiterMatch) {
    const left = delimiterMatch[1].trim();
    const right = stripTranslationPrefix(delimiterMatch[2]);
    if (left && right && (VIETNAMESE_CHAR_REGEX.test(right) || /^(?:Dịch|Nghĩa)/i.test(delimiterMatch[2].trim()))) {
      return {
        englishSentence: left,
        vietnameseTranslation: right,
      };
    }
  }

  // 3) Em-dash / En-dash / spaced hyphen separator when right side contains Vietnamese diacritics
  const dashMatch = raw.match(/^(.+?)\s+(?:—|–|-)\s+(.+)$/);
  if (dashMatch) {
    const left = dashMatch[1].trim();
    const right = stripTranslationPrefix(dashMatch[2]);
    if (left && right && !VIETNAMESE_CHAR_REGEX.test(left) && VIETNAMESE_CHAR_REGEX.test(right)) {
      return {
        englishSentence: left,
        vietnameseTranslation: right,
      };
    }
  }

  // 4) Trailing Vietnamese parenthetical: "Sentence. (Bản dịch tiếng Việt.)"
  const parenMatch = raw.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
  if (parenMatch) {
    const left = parenMatch[1].trim();
    const inner = stripTranslationPrefix(parenMatch[2]);
    if (left && inner && VIETNAMESE_CHAR_REGEX.test(inner) && !VIETNAMESE_CHAR_REGEX.test(left)) {
      return {
        englishSentence: left,
        vietnameseTranslation: inner,
      };
    }
  }

  return {
    englishSentence: raw,
    vietnameseTranslation: null,
  };
}

function buildTokenMorphologyPattern(rawToken: string): string {
  const token = rawToken.trim();
  if (!token) return '';
  const lower = token.toLowerCase();

  // Keep short particles/prepositions exact to avoid over-matching inside other words
  if (PARTICLE_OR_PREPOSITION_SET.has(lower)) {
    return escapeRegex(token);
  }

  const patterns: string[] = [];

  const irregularForms = IRREGULAR_VARIANT_MAP.get(lower);
  if (irregularForms && irregularForms.length > 0) {
    for (const f of irregularForms) {
      patterns.push(escapeRegex(f));
    }
  }

  if (!/^[a-zA-Z0-9'-]+$/.test(token)) {
    patterns.push(escapeRegex(token));
    return `(?:${Array.from(new Set(patterns)).join('|')})`;
  }

  // Consonant + 'y' -> apply / applies / applied / applying / applier
  if (token.length >= 3 && /[bcdfghjklmnpqrstvwxz]y$/i.test(token)) {
    const stem = escapeRegex(token.slice(0, -1));
    patterns.push(`${stem}(?:y|ies|ied|ying|ier|iest|ily)`);
  } else if (token.length >= 3 && /ie$/i.test(token)) {
    // tie -> tie / ties / tied / tying
    const stem = escapeRegex(token.slice(0, -2));
    patterns.push(`${stem}(?:ie|ies|ied|ying)`);
  } else if (token.length >= 3 && /[a-df-z]e$/i.test(token)) {
    // Silent -e (e.g., make -> making, reserve -> reserved/reserving, manage -> manager)
    const stem = escapeRegex(token.slice(0, -1));
    patterns.push(`${stem}(?:e|es|ed|d|ing|er|ers|est|ly)?`);
  } else if (token.length >= 3 && /[aeiou][bcdfghjklmnpqrstvwxz]$/i.test(token)) {
    // CVC doubled consonant (e.g., stop -> stopped/stopping, submit -> submitted/submitting, plan -> planned)
    const lastChar = escapeRegex(token.slice(-1));
    patterns.push(`${escapeRegex(token)}${lastChar}?(?:s|es|ed|d|ing|er|ers|est|ly)?`);
  } else {
    patterns.push(`${escapeRegex(token)}(?:s|es|ed|d|ing|er|ers|est|ly)?`);
  }

  // Always allow direct possessive/plural/regular suffix fallback too
  patterns.push(`${escapeRegex(token)}(?:s|es)?`);

  // Deduplicate & sort longer alternations first so regex prefers longest match
  const unique = Array.from(new Set(patterns)).sort((a, b) => b.length - a.length);
  return `(?:${unique.join('|')})`;
}

/**
 * Che từ / cụm từ mục tiêu trong câu ví dụ tiếng Anh, hỗ trợ:
 * - Chia đuôi (-s, -es, -ies, -ed, -ied, gấp đôi phụ âm, bỏ e + -ing, -er/-est/-ly)
 * - 110+ động từ bất quy tắc (take -> took/taken, write -> wrote/written...)
 * - Phrasal verbs & Collocations liền kề (sign up, took over) VÀ bị tách bởi tân ngữ ngắn (turn [it/the offer] down).
 */
export function maskTargetWordInSentence(
  englishSentence: string,
  targetWord: string
): ClozeMaskResult {
  const sentence = (englishSentence ?? '').trim();
  const cleanWord = cleanTargetVocabWord(targetWord);
  if (!sentence) {
    return {
      maskedSentence: '',
      segments: [],
      matched: false,
      matchedOriginalTexts: [],
      matchedOriginalText: '',
    };
  }
  if (!cleanWord) {
    return {
      maskedSentence: sentence,
      segments: [{ text: sentence, isTarget: false }],
      matched: false,
      matchedOriginalTexts: [],
      matchedOriginalText: '',
    };
  }

  const tokens = cleanWord.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return {
      maskedSentence: sentence,
      segments: [{ text: sentence, isTarget: false }],
      matched: false,
      matchedOriginalTexts: [],
      matchedOriginalText: '',
    };
  }

  const tokenPatterns = tokens.map((t) => buildTokenMorphologyPattern(t));
  const contiguousBody = tokenPatterns.join('\\s+');
  const startsWordChar = /^[a-zA-Z0-9]/.test(cleanWord);
  const endsWordChar = /[a-zA-Z0-9]$/.test(cleanWord);
  const startBoundary = startsWordChar ? '\\b' : '';
  const endBoundary = endsWordChar ? '\\b' : '';

  const isSeparablePhrasal =
    tokens.length >= 2 && PARTICLE_OR_PREPOSITION_SET.has(tokens[tokens.length - 1].toLowerCase());

  // Build regex: contiguous first; if separable phrasal verb, also match "verb <1..3 object words> particle"
  let regex: RegExp;
  if (isSeparablePhrasal) {
    const headBody = tokenPatterns.slice(0, -1).join('\\s+');
    const tailPattern = tokenPatterns[tokenPatterns.length - 1];
    // Captures for separated match: group 2 = head verb(s), group 3 = whitespace+object+whitespace, group 4 = particle
    regex = new RegExp(
      `(${startBoundary}${contiguousBody}${endBoundary})|${startBoundary}(${headBody})(\\s+[a-zA-Z0-9'-]+(?:\\s+[a-zA-Z0-9'-]+){0,2}\\s+)(${tailPattern})\\b`,
      'gi'
    );
  } else {
    regex = new RegExp(`(${startBoundary}${contiguousBody}${endBoundary})`, 'gi');
  }

  const segments: ClozeSegment[] = [];
  const matchedOriginalTexts: string[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(sentence)) !== null) {
    if (match[0].length === 0) {
      regex.lastIndex += 1;
      continue;
    }

    if (match.index > lastIndex) {
      segments.push({
        text: sentence.slice(lastIndex, match.index),
        isTarget: false,
      });
    }

    if (match[1]) {
      // Contiguous match
      segments.push({ text: match[1], isTarget: true });
      matchedOriginalTexts.push(match[1]);
    } else if (match[2] && match[3] && match[4]) {
      // Separated phrasal verb: keep middle object visible!
      segments.push({ text: match[2], isTarget: true });
      segments.push({ text: match[3], isTarget: false });
      segments.push({ text: match[4], isTarget: true });
      matchedOriginalTexts.push(match[2], match[4]);
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < sentence.length) {
    segments.push({
      text: sentence.slice(lastIndex),
      isTarget: false,
    });
  }

  const matched = matchedOriginalTexts.length > 0;
  if (!matched) {
    return {
      maskedSentence: sentence,
      segments: [{ text: sentence, isTarget: false }],
      matched: false,
      matchedOriginalTexts: [],
      matchedOriginalText: '',
    };
  }

  const maskedSentence = segments
    .map((seg) => (seg.isTarget ? CLOZE_PLACEHOLDER : seg.text))
    .join('');

  return {
    maskedSentence,
    segments,
    matched: true,
    matchedOriginalTexts,
    matchedOriginalText:
      matchedOriginalTexts.length === 1
        ? matchedOriginalTexts[0]
        : matchedOriginalTexts.join(' ... '),
  };
}

/**
 * Tách câu ví dụ tiếng Anh thành các đoạn để tô sáng từ mục tiêu cho chiều Anh -> Việt.
 */
export function highlightTargetWordInSentence(
  englishSentence: string,
  targetWord: string
): ClozeSegment[] {
  return maskTargetWordInSentence(englishSentence, targetWord).segments;
}

/**
 * Tính bước mở gợi ý tiếp theo (tự động nhảy cóc qua bước thiếu Hình ảnh hoặc thiếu Câu ví dụ).
 */
export function getNextRevealStep(
  currentStep: FlashcardRevealStep,
  hasImage: boolean,
  hasExample: boolean
): FlashcardRevealStep {
  if (currentStep === 0) {
    if (hasImage) return 1;
    if (hasExample) return 2;
    return 3;
  }
  if (currentStep === 1) {
    if (hasExample) return 2;
    return 3;
  }
  return 3;
}

/**
 * Nhãn hướng dẫn rõ ràng bước sắp mở trên nút/chỉ dẫn dưới thẻ.
 */
export function getRevealStepPrompt(
  currentStep: FlashcardRevealStep,
  hasImage: boolean,
  hasExample: boolean
): string {
  const nextStep = getNextRevealStep(currentStep, hasImage, hasExample);
  if (nextStep === 1) {
    return '👆 Chạm thẻ hoặc nhấn Space: Mở Hình ảnh minh hoạ (1/3)';
  }
  if (nextStep === 2) {
    return currentStep === 0
      ? '👆 Chạm thẻ hoặc nhấn Space: Mở Câu ví dụ gợi ý (2/3)'
      : '👆 Chạm thêm lần nữa: Mở Câu ví dụ gợi ý (2/3)';
  }
  return currentStep === 0
    ? '👆 Chạm thẻ hoặc nhấn Space: Xem Đáp án (3/3)'
    : '👆 Chạm lần nữa: Xem Đáp án (3/3)';
}
