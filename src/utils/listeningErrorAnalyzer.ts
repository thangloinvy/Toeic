import { ERROR_TAXONOMY, ErrorTagId } from '../constants/errorTaxonomy';
import {
  ListeningDiagnosticEvidence,
  ListeningDiagnosticHypothesis,
  ScriptHighlightSpan,
  SuspiciousKeyConflict,
} from '../types';
import {
  Part2PromptType,
  ScriptResolvableQuestion,
  ScriptTurn,
  detectPart2PromptType,
  isPlaceholderListeningQuestionText,
  isPlaceholderOptionText,
  parsePart1Script,
  parsePart2Script,
  parsePart34Script,
  resolveListeningScript,
  splitPipeTeacherNote,
} from './listeningScriptParser';

export interface ListeningDiagnosis {
  error_tags: ErrorTagId[];
  primary_tag: ErrorTagId | null;
  sub_skill: string;
  auto_confidence: number;
  auto_tag_reason: string;
  diagnostic_evidence: ListeningDiagnosticEvidence;
}

export interface ListeningAnalyzeInput extends ScriptResolvableQuestion {
  question_text?: string | null;
  correct_option?: string | null;
  selected_option?: string | null;
  evidence_sentence?: string | null;
  audio_replay_count?: number;
  order_in_group?: number; // 0, 1, 2 for 3-question Part 3/4 clusters
  groupQuestions?: readonly ScriptResolvableQuestion[];
}

export interface PhoneticTrapPair {
  sourceWord: string;
  trapWord: string;
  score: number;
}

export interface OptionTurnMatch {
  bestTurn: ScriptTurn | null;
  overlapScore: number;
  matchedTokens: string[];
  positionRatio: number | null;
}

const STOPWORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'to', 'of', 'in', 'on', 'at', 'for', 'with', 'by', 'from', 'and', 'or',
  'that', 'this', 'these', 'those', 'it', 'its', 'they', 'them', 'their',
  'we', 'us', 'our', 'you', 'your', 'i', 'me', 'my', 'he', 'him', 'his',
  'she', 'her', 'do', 'does', 'did', 'will', 'would', 'can', 'could',
  'should', 'may', 'might', 'must', 'have', 'has', 'had', 'very', 'just',
  'some', 'any', 'about', 'there', 'here', 'not', 'no', 'yes', 'so', 'as',
  'if', 'then', 'than', 'too', 'also', 'well', 'now', 'all', 'get', 'got',
  'one', 'two', 'out', 'up', 'into', 'over', 'what', 'when', 'where',
  'who', 'why', 'how', 'which', 'please', 'thank', 'thanks', 'sure',
  'okay', 'going', 'want', 'need', 'like', 'know', 'think', 'make',
]);

const CONTRAST_PIVOTS = [
  'on second thought',
  'rather than',
  'changed to',
  'no longer',
  'used to',
  'unfortunately',
  'actually',
  'however',
  'instead',
  'originally',
  'except',
  'sorry',
  'wait',
  'but',
  'now',
];

const PART1_LOCATION_PREPS = new Set([
  'on', 'in', 'under', 'next', 'beside', 'against', 'across', 'behind',
  'between', 'near', 'above', 'below', 'inside', 'outside', 'along', 'into',
]);

// ============================================================================
// 3.1. 4 BỘ CÔNG CỤ NGÔN NGỮ HỌC LÕI (DETERMINISTIC NLP HELPERS)
// ============================================================================

export function stemEnglishWord(rawWord: string): string {
  let w = rawWord.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length <= 3) return w;

  if (w.endsWith('ies') && w.length > 4) {
    return `${w.slice(0, -3)}y`;
  }
  if (w.endsWith('ation') && w.length > 7) {
    return w.slice(0, -5);
  }
  if (w.endsWith('tion') && w.length > 6) {
    return w.slice(0, -4);
  }
  if (w.endsWith('ment') && w.length > 6) {
    return w.slice(0, -4);
  }
  if (w.endsWith('ing') && w.length > 5) {
    let base = w.slice(0, -3);
    if (base.length >= 3 && base[base.length - 1] === base[base.length - 2]) {
      base = base.slice(0, -1);
    }
    return base;
  }
  if (w.endsWith('ed') && w.length > 4) {
    let base = w.slice(0, -2);
    if (base.length >= 3 && base[base.length - 1] === base[base.length - 2]) {
      base = base.slice(0, -1);
    }
    return base;
  }
  if (w.endsWith('ly') && w.length > 5) {
    return w.slice(0, -2);
  }
  if (w.endsWith('es') && w.length > 4 && /(?:sh|ch|x|z|s)es$/.test(w)) {
    return w.slice(0, -2);
  }
  if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && w.length > 3) {
    return w.slice(0, -1);
  }
  return w;
}

export interface ContentToken {
  raw: string;
  lower: string;
  stem: string;
}

export function extractContentTokens(text: string): ContentToken[] {
  const matches = (text ?? '').match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) ?? [];
  const out: ContentToken[] = [];
  for (const m of matches) {
    const clean = m.replace(/'s$|'t$|'re$|'ve$|'ll$|'d$|'m$/i, '');
    const lower = clean.toLowerCase();
    if (lower.length < 3 || STOPWORDS.has(lower)) continue;
    const stem = stemEnglishWord(lower);
    if (stem.length < 2) continue;
    out.push({ raw: clean, lower, stem });
  }
  return out;
}

function isSameStem(a: ContentToken, b: ContentToken): boolean {
  if (a.lower === b.lower || a.stem === b.stem) return true;
  // Handle silent-e stem pairs like file/fil (filing -> fil, file -> file)
  if (
    (a.stem.length >= 3 && b.lower === `${a.stem}e`) ||
    (b.stem.length >= 3 && a.lower === `${b.stem}e`) ||
    (a.stem.length >= 3 && b.stem === `${a.stem}e`) ||
    (b.stem.length >= 3 && a.stem === `${b.stem}e`)
  ) {
    return true;
  }
  return false;
}

/**
 * Chuẩn hóa âm vị tiếng Anh (Phonetic Key).
 */
export function toPhoneticKey(word: string): string {
  let w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return '';

  w = w
    .replace(/^kn/, 'n')
    .replace(/^wr/, 'r')
    .replace(/ph/g, 'f')
    .replace(/gh/g, '')
    .replace(/ck/g, 'k')
    .replace(/qu/g, 'kw')
    .replace(/tion|sion/g, 'Xn')
    .replace(/sh|ci(?=[aeiou])|ti(?=[aeiou])/g, 'X')
    .replace(/ch/g, 'C')
    .replace(/th/g, 'T')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/x/g, 'ks');

  if (w.length > 3 && w.endsWith('e')) {
    w = w.slice(0, -1);
  }

  w = w
    .replace(/ee|ea|ie|ei/g, 'i')
    .replace(/oo|ou|ow/g, 'u')
    .replace(/ai|ay/g, 'a')
    .replace(/oa/g, 'o')
    .replace(/([a-zA-Z])\1+/g, '$1');

  return w;
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function similarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 0;
  return 1 - levenshteinDistance(a, b) / maxLen;
}

/**
 * Phát hiện cặp từ cận âm / đồng âm giữa textA và textB (loại trừ từ giống hệt / cùng gốc từ).
 */
export function findPhoneticTrapPairs(
  textA: string,
  textB: string
): PhoneticTrapPair[] {
  const tokensA = extractContentTokens(textA);
  const tokensB = extractContentTokens(textB);
  const pairs: PhoneticTrapPair[] = [];
  const seen = new Set<string>();

  for (const a of tokensA) {
    if (a.lower.length < 3) continue;
    const pkA = toPhoneticKey(a.lower);
    const pkAStem = toPhoneticKey(a.stem);
    if (pkA.length < 2) continue;

    for (const b of tokensB) {
      if (b.lower.length < 3) continue;
      if (isSameStem(a, b)) continue;

      const pairKey = `${a.lower}::${b.lower}`;
      if (seen.has(pairKey)) continue;

      const pkB = toPhoneticKey(b.lower);
      const pkBStem = toPhoneticKey(b.stem);
      if (pkB.length < 2) continue;

      let score = 0;

      // Condition 1: Exact homophone
      if (pkA === pkB || (pkAStem.length >= 3 && pkAStem === pkBStem)) {
        score = 1.0;
      } else {
        // Condition 2: High Levenshtein similarity on phonetic keys
        const simFull = similarity(pkA, pkB);
        const simStem =
          pkAStem.length >= 3 && pkBStem.length >= 3
            ? similarity(pkAStem, pkBStem)
            : 0;
        const bestSim = Math.max(simFull, simStem);
        if (bestSim >= 0.72) {
          score = Number(bestSim.toFixed(2));
        } else {
          // Condition 3: Long word contains root/tail syllable of the other
          const longerRaw = a.lower.length >= b.lower.length ? a.lower : b.lower;
          const shorterRaw = a.lower.length >= b.lower.length ? b.lower : a.lower;
          const shorterStem = a.lower.length >= b.lower.length ? b.stem : a.stem;
          const longerPk = pkA.length >= pkB.length ? pkA : pkB;
          const shorterPk = pkA.length >= pkB.length ? pkB : pkA;

          const rawContains =
            (shorterRaw.length >= 4 && longerRaw.includes(shorterRaw)) ||
            (shorterStem.length >= 4 && longerRaw.includes(shorterStem));
          const pkContains =
            shorterPk.length >= 3 &&
            longerPk.length >= shorterPk.length + 2 &&
            longerPk.includes(shorterPk);
          // Tail rhyme check for pairs like demonstration <-> station
          const tailWindow = Math.min(longerPk.length, shorterPk.length + 1);
          const tailSim =
            shorterPk.length >= 4 && longerPk.length >= shorterPk.length + 2
              ? similarity(longerPk.slice(-tailWindow), shorterPk)
              : 0;

          if (rawContains || pkContains || tailSim >= 0.8) {
            score = rawContains ? 0.86 : tailSim >= 0.8 ? Number(tailSim.toFixed(2)) : 0.8;
          }
        }
      }

      if (score > 0) {
        seen.add(pairKey);
        pairs.push({ sourceWord: a.raw, trapWord: b.raw, score });
      }
    }
  }

  return pairs.sort((x, y) => y.score - x.score);
}

/**
 * Tìm các cặp từ lặp nguyên văn hoặc cùng gốc từ giữa textA và textB.
 */
function findExactOrStemRepeats(
  textA: string,
  textB: string
): Array<{ from: string; to: string }> {
  const tokensA = extractContentTokens(textA);
  const tokensB = extractContentTokens(textB);
  const repeats: Array<{ from: string; to: string }> = [];
  const seen = new Set<string>();

  for (const a of tokensA) {
    for (const b of tokensB) {
      if (isSameStem(a, b)) {
        const key = `${a.stem}`;
        if (!seen.has(key)) {
          seen.add(key);
          repeats.push({ from: a.raw, to: b.raw });
        }
      }
    }
  }
  return repeats;
}

/**
 * Định vị câu/lượt thoại bằng chứng khớp nhất với optionText trong Script Part 3/4.
 */
export function locateOptionInScript(
  optionText: string,
  turns: readonly ScriptTurn[]
): OptionTurnMatch {
  const optTokens = extractContentTokens(optionText);
  if (optTokens.length === 0 || turns.length === 0) {
    return { bestTurn: null, overlapScore: 0, matchedTokens: [], positionRatio: null };
  }

  // Also capture numeric tokens (times, prices, room numbers, days)
  const optNums = (optionText.match(/\b\d+(?:[.:]\d+)?\b/g) ?? []).map((n) => n.toLowerCase());
  const optBigrams = new Set<string>();
  for (let i = 0; i < optTokens.length - 1; i++) {
    optBigrams.add(`${optTokens[i].stem}_${optTokens[i + 1].stem}`);
  }

  let bestTurn: ScriptTurn | null = null;
  let bestScore = 0;
  let bestMatched: string[] = [];

  for (const turn of turns) {
    const turnTokens = extractContentTokens(turn.text);
    const turnNums = new Set(
      (turn.text.match(/\b\d+(?:[.:]\d+)?\b/g) ?? []).map((n) => n.toLowerCase())
    );
    const matched: string[] = [];
    const matchedSet = new Set<string>();

    for (const ot of optTokens) {
      const hit = turnTokens.find((tt) => isSameStem(ot, tt));
      if (hit && !matchedSet.has(hit.lower)) {
        matchedSet.add(hit.lower);
        matched.push(hit.raw);
      }
    }

    let numHits = 0;
    for (const num of optNums) {
      if (turnNums.has(num)) {
        numHits += 1;
        matched.push(num);
      }
    }

    let bigramHits = 0;
    if (optBigrams.size > 0) {
      for (let i = 0; i < turnTokens.length - 1; i++) {
        const bg = `${turnTokens[i].stem}_${turnTokens[i + 1].stem}`;
        if (optBigrams.has(bg)) bigramHits += 1;
      }
    }

    const denom = optTokens.length + optNums.length;
    const baseOverlap = denom > 0 ? (matchedSet.size + numHits) / denom : 0;
    const bigramBonus = optBigrams.size > 0 ? (bigramHits / optBigrams.size) * 0.2 : 0;
    const score = Math.min(1, Number((baseOverlap + bigramBonus).toFixed(3)));

    if (score > bestScore) {
      bestScore = score;
      bestTurn = turn;
      bestMatched = matched;
    }
  }

  return {
    bestTurn,
    overlapScore: bestScore,
    matchedTokens: bestMatched,
    positionRatio: bestTurn ? bestTurn.positionRatio : null,
  };
}

/**
 * Tìm từ nối đảo chiều (Contrast Pivot) trong một đoạn text.
 */
function findContrastPivot(text: string): { word: string; index: number } | null {
  const lower = text.toLowerCase();
  let best: { word: string; index: number } | null = null;

  for (const pivot of CONTRAST_PIVOTS) {
    const re = new RegExp(`\\b${pivot.replace(/\s+/g, '\\s+')}\\b`, 'i');
    const m = re.exec(lower);
    if (m) {
      // Prefer strong pivots like but/however/actually/instead over "now"
      const isStrong = pivot !== 'now' && pivot !== 'wait';
      if (!best || (isStrong && (best.word === 'now' || best.word === 'wait')) || m.index < best.index) {
        best = { word: text.slice(m.index, m.index + m[0].length), index: m.index };
      }
    }
  }
  return best;
}

// ============================================================================
// PART 2 HELPERS
// ============================================================================

type Part2AnswerCategory =
  | 'place'
  | 'time'
  | 'person'
  | 'reason'
  | 'frequency_cost'
  | 'yes_no'
  | 'other';

function detectAnswerCategory(responseText: string): Part2AnswerCategory {
  const text = (responseText ?? '').trim();
  const lower = text.toLowerCase();
  if (!lower) return 'other';

  if (/^(?:yes|no|yeah|nope|sure|of course|certainly|not really)\b/i.test(lower)) {
    return 'yes_no';
  }
  if (/\b(?:because|due to|since|so that|in order to)\b/i.test(lower)) {
    return 'reason';
  }
  if (
    /\b(?:once|twice|three times)\s+(?:a|per)\s+(?:day|week|month|year)\b/i.test(lower) ||
    /\bevery\s+(?:day|week|month|morning|afternoon|monday|tuesday|wednesday|thursday|friday)\b/i.test(lower) ||
    /\$\s*\d+|\b\d+\s*(?:dollars|cents|euros|percent|%)\b/i.test(lower)
  ) {
    return 'frequency_cost';
  }
  if (
    /\b(?:o'clock|a\.?m\.?|p\.?m\.?|tomorrow|yesterday|tonight|today|noon|midnight|lunchtime|next\s+(?:week|month|year|monday|tuesday|wednesday|thursday|friday)|last\s+(?:week|month|night)|in\s+(?:an?\s+hour|\d+\s*(?:minutes|hours|days|weeks))|ago|until\s+\w+|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december)\b/i.test(
      lower
    )
  ) {
    return 'time';
  }
  if (
    /\b(?:room\s+\w+|floor|building|desk|street|avenue|hallway|lobby|office|closet|shelf|cabinet|warehouse|station|next to|down the hall|across from|on the left|on the right|in the \w+|at the \w+|near the \w+|upstairs|downstairs)\b/i.test(
      lower
    )
  ) {
    return 'place';
  }
  if (
    /\b(?:mr\.|ms\.|mrs\.|dr\.|manager|director|assistant|supervisor|receptionist|technician|accountant|department|team|staff)\b/i.test(
      lower
    ) ||
    /^(?:he|she)\s+(?:will|is|did|was|has)\b/i.test(lower)
  ) {
    return 'person';
  }
  return 'other';
}

const INDIRECT_ANSWER_RE =
  /\b(?:not sure|don't know|didn't know|no idea|ask\s+\w+|check\s+with|call\s+the|let me check|depends|hasn't been|haven't\s+\w+|being revised|must be approved|needs?\s+to be approved|canceled|cancelled|out of|i'm leaving|already|free because|avoid|actually|why don't we|still waiting|haven't decided|not yet|it's up to|talk to|contact\s+\w+)\b/i;

function isIndirectPart2Answer(
  promptType: Part2PromptType,
  correctText: string
): boolean {
  if (!correctText) return false;
  if (INDIRECT_ANSWER_RE.test(correctText)) return true;
  if (correctText.trim().endsWith('?')) return true;

  const cat = detectAnswerCategory(correctText);
  if (promptType === 'wh_where' && cat !== 'place') return true;
  if (promptType === 'wh_when' && cat !== 'time') return true;
  if (promptType === 'wh_who' && cat !== 'person') return true;
  if (promptType === 'wh_how_cost' && cat !== 'frequency_cost') return true;
  if (promptType === 'wh_how_freq' && cat !== 'frequency_cost') return true;
  if (promptType === 'choice' && cat === 'other' && !/\b(?:either|neither|both|first|second|former|latter)\b/i.test(correctText)) {
    return true;
  }
  return false;
}

function getPromptTypeLabelVi(promptType: Part2PromptType): string {
  switch (promptType) {
    case 'wh_who': return 'Who (Hỏi người)';
    case 'wh_where': return 'Where (Hỏi địa điểm)';
    case 'wh_when': return 'When (Hỏi thời gian)';
    case 'wh_why': return 'Why (Hỏi lý do)';
    case 'wh_what': return 'What/Which';
    case 'wh_how_freq': return 'How often (Tần suất)';
    case 'wh_how_duration': return 'How long (Thời lượng)';
    case 'wh_how_cost': return 'How much/many (Chi phí/Số lượng)';
    case 'wh_how_method': return 'How (Cách thức)';
    case 'choice': return 'Câu hỏi lựa chọn (Or)';
    case 'tag': return 'Câu hỏi đuôi (Tag)';
    case 'negative': return 'Câu hỏi phủ định';
    case 'yes_no': return 'Câu hỏi Yes/No';
    default: return 'Câu trần thuật (Statement)';
  }
}

function getCategoryLabelVi(cat: Part2AnswerCategory): string {
  switch (cat) {
    case 'place': return 'địa điểm (Where)';
    case 'time': return 'thời gian (When)';
    case 'person': return 'người/chức vụ (Who)';
    case 'reason': return 'lý do (Why)';
    case 'frequency_cost': return 'tần suất/giá cả (How often/much)';
    case 'yes_no': return 'Yes/No';
    default: return 'thông tin khác';
  }
}

// ============================================================================
// APPLIED LINGUISTICS MULTI-LAYER PART 2 CLASSIFIERS (PRAGMATICS & FORM)
// ============================================================================

type Part2StemSpeechAct =
  | 'POSSESSION_AVAILABILITY'
  | 'ACTION_REQUEST_COMMAND'
  | 'CHOICE_ALTERNATIVE'
  | 'OFFER_INVITATION_POLAR'
  | 'WH_INFO'
  | 'TAG_NEGATIVE_CHECK'
  | 'STATEMENT_COMMENT';

type Part2OptionSpeechAct =
  | 'COMPLIANCE_PLEASER'
  | 'YES_NO_POLAR'
  | 'OTHER';

interface ClassifiedStemSpeechAct {
  act: Part2StemSpeechAct;
  anchorPhrase: string;
  choiceOptions?: [string, string];
  isPoliteOfferChoice?: boolean;
  trailingNounPhrase?: string;
}

interface ClassifiedOptionSpeechAct {
  act: Part2OptionSpeechAct;
  matchedPhrase?: string;
  startsYesNo?: string;
}

interface VerbEchoTenseMismatch {
  stemWord: string;
  optionWord: string;
  baseLemma: string;
  stemIsNonPast: boolean;
  optionIsPast: boolean;
  hasAnaphoricPronoun: boolean;
  pronounWord?: string;
}

interface PhrasalVerbPolysemyEntry {
  base: string;
  verbRe: string;
  particleRe: string;
  rootStemRe: string;
  meaningVi: string;
  paraphrases: RegExp[];
}

interface PhrasalVerbTrapMatch {
  phrasalQuote: string;
  trapWordQuote: string;
  trapContextQuote: string;
  meaningVi: string;
  paraphraseQuote?: string;
  usedAsDifferentPos: boolean;
}

const DETERMINER_PREFIX_RE_SRC =
  '(?:a|an|the|my|your|his|her|our|their|this|that|these|those|some|any|one|no|new|old)';

const PHRASAL_VERB_POLYSEMY_BANK: readonly PhrasalVerbPolysemyEntry[] = [
  {
    base: 'sign up',
    verbRe: 'sign|signs|signed|signing',
    particleRe: 'up',
    rootStemRe: 'sign|signs|signed|signing',
    meaningVi: 'đăng ký tham gia',
    paraphrases: [
      /\b(?:write|put)\s+(?:my|our|his|her|your)\s+name\s+down\b/i,
      /\bregister(?:ed|s|ing)?\b/i,
      /\bjoin(?:ed|ing|s)?\b/i,
      /\bcount\s+me\s+in\b/i,
    ],
  },
  {
    base: 'turn down',
    verbRe: 'turn|turns|turned|turning',
    particleRe: 'down',
    rootStemRe: 'turn|turns|turned|turning',
    meaningVi: 'từ chối / giảm âm lượng',
    paraphrases: [
      /\b(?:refuse|decline|reject)(?:d|ed|s)?\b/i,
      /\blower(?:ed|s)?\b/i,
      /\bdidn't\s+accept\b/i,
    ],
  },
  {
    base: 'pick up',
    verbRe: 'pick|picks|picked|picking',
    particleRe: 'up',
    rootStemRe: 'pick|picks|picked|picking',
    meaningVi: 'đón ai / lấy đồ',
    paraphrases: [
      /\b(?:collect|fetch|grab)(?:ed|s|ing)?\b/i,
      /\bgive\s+(?:you|him|her|them|me)\s+a\s+(?:ride|lift)\b/i,
    ],
  },
  {
    base: 'look into',
    verbRe: 'look|looks|looked|looking',
    particleRe: 'into',
    rootStemRe: 'look|looks|looked|looking',
    meaningVi: 'điều tra / xem xét kỹ',
    paraphrases: [
      /\b(?:investigate|examine|inspect|research)(?:d|ed|s|ing)?\b/i,
      /\bcheck\s+(?:it\s+)?on\b/i,
    ],
  },
  {
    base: 'check out',
    verbRe: 'check|checks|checked|checking',
    particleRe: 'out',
    rootStemRe: 'check|checks|checked|checking|cheque',
    meaningVi: 'trả phòng / xem thử / mượn',
    paraphrases: [
      /\bsettle\s+the\s+bill\b/i,
      /\bleave\s+the\s+hotel\b/i,
      /\btake\s+a\s+look\b/i,
    ],
  },
  {
    base: 'put off',
    verbRe: 'put|puts|putting',
    particleRe: 'off',
    rootStemRe: 'put|puts|putting',
    meaningVi: 'trì hoãn',
    paraphrases: [
      /\b(?:postpone|delay|reschedule)(?:d|ed|s|ing)?\b/i,
      /\bpush\s+(?:it\s+)?back\b/i,
    ],
  },
  {
    base: 'call off',
    verbRe: 'call|calls|called|calling',
    particleRe: 'off',
    rootStemRe: 'call|calls|called|calling',
    meaningVi: 'hủy bỏ',
    paraphrases: [/\bcancel(?:ed|led|s|ing)?\b/i],
  },
  {
    base: 'bring up',
    verbRe: 'bring|brings|brought|bringing',
    particleRe: 'up',
    rootStemRe: 'bring|brings|brought|bringing',
    meaningVi: 'đề cập / nêu vấn đề',
    paraphrases: [/\b(?:mention|raise)(?:d|ed|s|ing)?\b/i],
  },
  {
    base: 'run out',
    verbRe: 'run|runs|ran|running',
    particleRe: 'out',
    rootStemRe: 'run|runs|ran|running',
    meaningVi: 'hết sạch / cạn kiệt',
    paraphrases: [
      /\b(?:none|nothing|no\s+more)\s+left\b/i,
      /\ball\s+gone\b/i,
      /\border\s+more\b/i,
    ],
  },
  {
    base: 'take over',
    verbRe: 'take|takes|took|taken|taking',
    particleRe: 'over',
    rootStemRe: 'take|takes|took|taken|taking',
    meaningVi: 'tiếp quản / đảm nhiệm',
    paraphrases: [
      /\bbe\s+in\s+charge\b/i,
      /\b(?:replace|manage|handle)(?:d|s|ing)?\b/i,
    ],
  },
  {
    base: 'work out',
    verbRe: 'work|works|worked|working',
    particleRe: 'out',
    rootStemRe: 'work|works|worked|working',
    meaningVi: 'giải quyết / tính toán / tập luyện',
    paraphrases: [
      /\b(?:solve|resolve|arrange|exercise)(?:d|s|ing)?\b/i,
      /\bfigure\s+(?:it\s+)?out\b/i,
    ],
  },
  {
    base: 'set up',
    verbRe: 'set|sets|setting',
    particleRe: 'up',
    rootStemRe: 'set|sets|setting',
    meaningVi: 'thiết lập / sắp xếp',
    paraphrases: [/\b(?:arrange|install|organize|schedule|prepare)(?:d|s|ing)?\b/i],
  },
  {
    base: 'drop off',
    verbRe: 'drop|drops|dropped|dropping',
    particleRe: 'off',
    rootStemRe: 'drop|drops|dropped|dropping',
    meaningVi: 'giao đồ / cho ai xuống xe',
    paraphrases: [/\b(?:deliver|leave)(?:d|ed|s|ing)?\b/i],
  },
  {
    base: 'fill out',
    verbRe: 'fill|fills|filled|filling',
    particleRe: 'out',
    rootStemRe: 'fill|fills|filled|filling',
    meaningVi: 'điền vào biểu mẫu',
    paraphrases: [/\bcomplete\s+(?:the|this|a)\s+form\b/i],
  },
  {
    base: 'hand in',
    verbRe: 'hand|hands|handed|handing',
    particleRe: 'in',
    rootStemRe: 'hand|hands|handed|handing',
    meaningVi: 'nộp bài / nộp tài liệu',
    paraphrases: [/\b(?:submit|turn\s+in)(?:ted|s|ing)?\b/i],
  },
];

function detectPhrasalVerbPolysemyTrap(
  promptText: string,
  selText: string,
  corText: string
): PhrasalVerbTrapMatch | null {
  if (!promptText || !selText) return null;

  for (const entry of PHRASAL_VERB_POLYSEMY_BANK) {
    // Allow optional object pronoun between verb & particle, e.g. "put it off"
    const pvRe = new RegExp(
      `\\b(?:${entry.verbRe})(?:\\s+(?:it|them|this|that))?\\s+(?:${entry.particleRe})\\b`,
      'i'
    );
    const qMatch = pvRe.exec(promptText);
    if (!qMatch) continue;

    // Ensure selText does NOT use the same phrasal verb meaning, only echoes root stem
    if (pvRe.test(selText)) continue;

    const detTrapRe = new RegExp(
      `\\b(${DETERMINER_PREFIX_RE_SRC})\\s+(${entry.rootStemRe})\\b`,
      'i'
    );
    const detMatch = detTrapRe.exec(selText);
    const bareTrapRe = new RegExp(`\\b(${entry.rootStemRe})\\b`, 'i');
    const bareMatch = bareTrapRe.exec(selText);

    if (!detMatch && !bareMatch) continue;

    const trapWordQuote = detMatch ? detMatch[2] : bareMatch![1];
    const trapContextQuote = detMatch ? detMatch[0] : trapWordQuote;

    let paraphraseQuote: string | undefined;
    if (corText) {
      for (const pRe of entry.paraphrases) {
        const pm = pRe.exec(corText);
        if (pm) {
          paraphraseQuote = pm[0];
          break;
        }
      }
    }

    return {
      phrasalQuote: qMatch[0],
      trapWordQuote,
      trapContextQuote,
      meaningVi: entry.meaningVi,
      paraphraseQuote,
      usedAsDifferentPos: Boolean(detMatch),
    };
  }

  return null;
}

const TRAP_VERB_FAMILIES: Array<{
  lemma: string;
  presentForms: string[];
  pastForms: string[];
}> = [
  { lemma: 'like', presentForms: ['like', 'likes'], pastForms: ['liked'] },
  { lemma: 'want', presentForms: ['want', 'wants'], pastForms: ['wanted'] },
  { lemma: 'need', presentForms: ['need', 'needs'], pastForms: ['needed'] },
  { lemma: 'prefer', presentForms: ['prefer', 'prefers'], pastForms: ['preferred'] },
  { lemma: 'enjoy', presentForms: ['enjoy', 'enjoys'], pastForms: ['enjoyed'] },
  { lemma: 'work', presentForms: ['work', 'works'], pastForms: ['worked'] },
  { lemma: 'order', presentForms: ['order', 'orders'], pastForms: ['ordered'] },
  { lemma: 'meet', presentForms: ['meet', 'meets'], pastForms: ['met'] },
  { lemma: 'send', presentForms: ['send', 'sends'], pastForms: ['sent'] },
  { lemma: 'go', presentForms: ['go', 'goes'], pastForms: ['went'] },
  { lemma: 'take', presentForms: ['take', 'takes'], pastForms: ['took'] },
  { lemma: 'make', presentForms: ['make', 'makes'], pastForms: ['made'] },
  { lemma: 'buy', presentForms: ['buy', 'buys'], pastForms: ['bought'] },
  { lemma: 'see', presentForms: ['see', 'sees'], pastForms: ['saw'] },
  { lemma: 'eat', presentForms: ['eat', 'eats'], pastForms: ['ate'] },
  { lemma: 'drink', presentForms: ['drink', 'drinks'], pastForms: ['drank'] },
  { lemma: 'pay', presentForms: ['pay', 'pays'], pastForms: ['paid'] },
  { lemma: 'write', presentForms: ['write', 'writes'], pastForms: ['wrote'] },
  { lemma: 'leave', presentForms: ['leave', 'leaves'], pastForms: ['left'] },
  { lemma: 'come', presentForms: ['come', 'comes'], pastForms: ['came'] },
  { lemma: 'give', presentForms: ['give', 'gives'], pastForms: ['gave'] },
  { lemma: 'bring', presentForms: ['bring', 'brings'], pastForms: ['brought'] },
  { lemma: 'check', presentForms: ['check', 'checks'], pastForms: ['checked'] },
  { lemma: 'book', presentForms: ['book', 'books'], pastForms: ['booked'] },
  { lemma: 'reserve', presentForms: ['reserve', 'reserves'], pastForms: ['reserved'] },
  { lemma: 'visit', presentForms: ['visit', 'visits'], pastForms: ['visited'] },
  { lemma: 'attend', presentForms: ['attend', 'attends'], pastForms: ['attended'] },
  { lemma: 'finish', presentForms: ['finish', 'finishes'], pastForms: ['finished'] },
  { lemma: 'submit', presentForms: ['submit', 'submits'], pastForms: ['submitted'] },
  { lemma: 'call', presentForms: ['call', 'calls'], pastForms: ['called'] },
  { lemma: 'pick', presentForms: ['pick', 'picks'], pastForms: ['picked'] },
  { lemma: 'choose', presentForms: ['choose', 'chooses'], pastForms: ['chose'] },
  { lemma: 'find', presentForms: ['find', 'finds'], pastForms: ['found'] },
  { lemma: 'get', presentForms: ['get', 'gets'], pastForms: ['got'] },
  { lemma: 'try', presentForms: ['try', 'tries'], pastForms: ['tried'] },
  { lemma: 'use', presentForms: ['use', 'uses'], pastForms: ['used'] },
  { lemma: 'plan', presentForms: ['plan', 'plans'], pastForms: ['planned'] },
  { lemma: 'review', presentForms: ['review', 'reviews'], pastForms: ['reviewed'] },
  { lemma: 'prepare', presentForms: ['prepare', 'prepares'], pastForms: ['prepared'] },
];

function extractTrailingPhraseAfterAux(prompt: string): string | undefined {
  const m = prompt.match(
    /^(?:do|does|did|have|has|is|are)\s+(?:you|we|they|there)\s+(?:still\s+)?(?:have|got|a|an|any)?\s*(.+?)[?.!]*$/i
  );
  if (!m?.[1]) return undefined;
  const cleaned = m[1].trim();
  return cleaned.length >= 6 ? cleaned : undefined;
}

export function classifyPart2StemSpeechAct(
  promptText: string,
  promptType: Part2PromptType
): ClassifiedStemSpeechAct {
  const clean = (promptText ?? '').replace(/\s+/g, ' ').trim();
  const lower = clean.toLowerCase();

  if (!clean) {
    return { act: 'STATEMENT_COMMENT', anchorPhrase: '' };
  }

  // 1. Choice / Alternative (priority over Would you like... polar check!)
  if (
    promptType === 'choice' ||
    (/\bor\b/i.test(lower) &&
      !/\bor\s+(?:not|anything|something|so)\s*\??$/i.test(lower) &&
      /^(?:would you like|would you rather|do you prefer|do you want|should we|can we|can i|are we|did you|will you|which)\b/i.test(
        lower
      ))
  ) {
    const orSplit = clean.replace(/[?.!]+$/, '').match(
      /(?:would you like|would you rather|do you prefer|do you want|should we|can we|can i|are we|did you|will you)\s+(.+?)\s+\bor\b\s+(.+)$/i
    );
    const anchorMatch = clean.match(/^(?:would you like|would you rather|do you prefer|do you want|should we|can we|can i|are we|did you|will you|which)/i);
    return {
      act: 'CHOICE_ALTERNATIVE',
      anchorPhrase: anchorMatch?.[0] ?? clean.split(/\s+/).slice(0, 3).join(' '),
      choiceOptions: orSplit ? [orSplit[1].trim(), orSplit[2].trim()] : undefined,
      isPoliteOfferChoice: /^(?:would you like|do you want|would you rather)\b/i.test(lower),
    };
  }

  // 2. Possession / Availability (Do you have...?, Have you got...?, Is there / Are there...?)
  const possMatch = clean.match(
    /^(?:(?:do|does|did)\s+(?:you|we|they)\s+(?:still\s+)?have|(?:have|has)\s+(?:you|we|they)\s+got|(?:is|are)\s+there(?:\s+any|\s+an?)?)/i
  );
  if (possMatch) {
    return {
      act: 'POSSESSION_AVAILABILITY',
      anchorPhrase: possMatch[0].trim(),
      trailingNounPhrase: extractTrailingPhraseAfterAux(clean),
    };
  }

  // 3. Action Request / Command (Can/Could/Would/Will you + V, Please..., Why don't you..., Would you mind...)
  const reqMatch = clean.match(
    /^(?:(?:can|could|would|will)\s+you\s+(?!like\b|prefer\b|rather\b)[a-z]+|would you mind|why don't you|please)\b/i
  );
  if (reqMatch) {
    return {
      act: 'ACTION_REQUEST_COMMAND',
      anchorPhrase: reqMatch[0].trim(),
    };
  }

  // 4. Polar Offer / Invitation without OR (Would you like to...? / Would you like some...?)
  const offerMatch = clean.match(
    /^(?:would you like|can i get you|shall i|do you want)\b/i
  );
  if (offerMatch) {
    return {
      act: 'OFFER_INVITATION_POLAR',
      anchorPhrase: offerMatch[0].trim(),
    };
  }

  // 5. Wh- Info
  if (promptType.startsWith('wh_')) {
    return {
      act: 'WH_INFO',
      anchorPhrase: clean.split(/\s+/).slice(0, 2).join(' '),
    };
  }

  // 6. Tag / Negative check
  if (promptType === 'tag' || promptType === 'negative') {
    return {
      act: 'TAG_NEGATIVE_CHECK',
      anchorPhrase: clean.split(/\s+/).slice(0, 3).join(' '),
    };
  }

  // 7. Generic Yes/No or Statement
  return {
    act: promptType === 'yes_no' ? 'OFFER_INVITATION_POLAR' : 'STATEMENT_COMMENT',
    anchorPhrase: clean.split(/\s+/).slice(0, 3).join(' '),
  };
}

export function classifyPart2OptionSpeechAct(
  optionText: string
): ClassifiedOptionSpeechAct {
  const clean = (optionText ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return { act: 'OTHER' };

  const pleaserMatch = clean.match(
    /\b(?:that won't be a problem|no problem|won't be a problem|certainly,?\s*right away|right away|i'd be (?:happy|glad) to|happy to help|glad to help|i'll take care of (?:it|that)|take care of it right|yes,?\s*i can do that|sure thing|consider it done|of course,?\s*i will)\b/i
  );
  const yesNoMatch = clean.match(
    /^(yes|no|yeah|nope|sure|of course|certainly|not really|ok|okay)\b/i
  );

  if (pleaserMatch) {
    return {
      act: 'COMPLIANCE_PLEASER',
      matchedPhrase: pleaserMatch[0],
      startsYesNo: yesNoMatch?.[1],
    };
  }

  if (yesNoMatch) {
    return {
      act: 'YES_NO_POLAR',
      startsYesNo: yesNoMatch[1],
    };
  }

  return { act: 'OTHER' };
}

function detectLexicalEchoTenseMismatch(
  promptText: string,
  optionText: string
): VerbEchoTenseMismatch | null {
  const qLower = (promptText ?? '').toLowerCase();
  const oLower = (optionText ?? '').toLowerCase();
  if (!qLower || !oLower) return null;

  const stemIsNonPast =
    /^(?:would you like|do you want|do you have|will you|can we|should we|could we|are we going to|do you prefer)\b/i.test(
      qLower
    );
  if (!stemIsNonPast) return null;

  const pronounMatch = oLower.match(/\b(it|them|that)\b/);

  // 1. Check explicit family map (captures 'like' -> 'liked' even though 'like' is a generic stopword)
  for (const fam of TRAP_VERB_FAMILIES) {
    let qHit: string | null = null;
    for (const pf of fam.presentForms) {
      const m = promptText.match(new RegExp(`\\b${pf}\\b`, 'i'));
      if (m) {
        qHit = m[0];
        break;
      }
    }
    if (!qHit) continue;

    for (const past of fam.pastForms) {
      const mPast = optionText.match(new RegExp(`\\b${past}\\b`, 'i'));
      if (mPast) {
        return {
          stemWord: qHit,
          optionWord: mPast[0],
          baseLemma: fam.lemma,
          stemIsNonPast: true,
          optionIsPast: true,
          hasAnaphoricPronoun: Boolean(pronounMatch),
          pronounWord: pronounMatch?.[1],
        };
      }
    }
  }

  // 2. Fallback: generic stem repeat where option uses regular -ed past form after I/we/he/she/they
  const repeats = findExactOrStemRepeats(promptText, optionText);
  for (const rep of repeats) {
    if (
      /\b(?:i|we|he|she|they)\s+\w+(?:ed|ied)\b/i.test(optionText) &&
      rep.to.toLowerCase().endsWith('ed') &&
      !rep.from.toLowerCase().endsWith('ed')
    ) {
      return {
        stemWord: rep.from,
        optionWord: rep.to,
        baseLemma: stemEnglishWord(rep.from),
        stemIsNonPast: true,
        optionIsPast: true,
        hasAnaphoricPronoun: Boolean(pronounMatch),
        pronounWord: pronounMatch?.[1],
      };
    }
  }

  return null;
}

function getStemSpeechActLabelVi(act: Part2StemSpeechAct): string {
  switch (act) {
    case 'POSSESSION_AVAILABILITY':
      return 'Hỏi tình trạng sở hữu / có sẵn (Do you have...? / Is there...?)';
    case 'ACTION_REQUEST_COMMAND':
      return 'Yêu cầu / Nhờ làm hành động (Can/Could/Would you + V...?)';
    case 'CHOICE_ALTERNATIVE':
      return 'Câu hỏi lựa chọn (A or B)';
    case 'OFFER_INVITATION_POLAR':
      return 'Lời mời / Đề nghị (Yes/No)';
    case 'WH_INFO':
      return 'Câu hỏi thông tin Wh-';
    case 'TAG_NEGATIVE_CHECK':
      return 'Câu hỏi đuôi / Phủ định';
    default:
      return 'Câu trần thuật / Mở đầu Part 2';
  }
}

// ============================================================================
// MAIN PART-SPECIFIC ANALYZERS
// ============================================================================

function analyzePart1(
  input: ListeningAnalyzeInput,
  rawScript: string,
  scriptMode: ListeningDiagnosticEvidence['script_mode']
): ListeningDiagnosis {
  const statements = parsePart1Script(rawScript);
  const map: Partial<Record<'A' | 'B' | 'C' | 'D', string>> = {};
  for (const s of statements) map[s.option] = s.text;

  // Fallback to question.options if script didn't have A–D lines
  for (const opt of ['A', 'B', 'C', 'D'] as const) {
    if (!map[opt] && input.options?.[opt]) {
      const rawVal = String(input.options[opt]).trim();
      if (!isPlaceholderOptionText(rawVal)) {
        const cleanVal = splitPipeTeacherNote(rawVal).englishText;
        if (cleanVal.length > 3) {
          map[opt] = cleanVal;
        }
      }
    }
  }

  const selKey = (input.selected_option?.toUpperCase() ?? null) as 'A' | 'B' | 'C' | 'D' | null;
  const corKey = (input.correct_option?.toUpperCase() ?? null) as 'A' | 'B' | 'C' | 'D' | null;
  const selText = selKey ? map[selKey] ?? '' : '';
  const corText = corKey ? map[corKey] ?? '' : '';

  const highlights: ScriptHighlightSpan[] = [];
  if (corText && corKey) {
    highlights.push({
      quote: corText,
      turnIndex: corKey,
      kind: 'answer',
      tooltip: `Đáp án đúng (${corKey})`,
    });
  }

  const tags: ErrorTagId[] = [];
  let primaryTag: ErrorTagId = 'p1_wrong_action_gesture';
  let subSkill = 'Mô tả tranh (Động từ & Vị trí)';
  let confidence = 0.72;
  let reason = 'Câu Part 1 mô tả tranh — cần đối chiếu chủ ngữ, động từ và vị trí vật thể.';
  let matchedTrapPairs: ListeningDiagnosticEvidence['matched_trap_pairs'];

  const passiveBeingRe = /\b(?:is|are)\s+being\s+\w+(?:ed|en|t)\b/i;

  if (selText && corText) {
    const selBeing = passiveBeingRe.exec(selText);
    const corBeing = passiveBeingRe.exec(corText);

    if (Boolean(selBeing) !== Boolean(corBeing)) {
      primaryTag = 'p1_passive_being_confusion';
      tags.push('p1_passive_being_confusion');
      subSkill = 'Bẫy bị động hành động (is being + V3)';
      confidence = 0.95;
      reason = `HS chọn (${selKey}) chứa cấu trúc đang được làm ('${selBeing ? selBeing[0] : 'trạng thái'}') trong khi đáp án đúng (${corKey}) mô tả ${corBeing ? 'hành động đang diễn ra' : 'trạng thái/hành động khác'}.`;
      if (selBeing && selKey) {
        highlights.push({
          quote: selBeing[0],
          turnIndex: selKey,
          kind: 'trap',
          tooltip: 'Bẫy bị động đang diễn ra (being + V3)',
        });
      }
    }

    const phoneticPairs = findPhoneticTrapPairs(corText, selText);
    if (phoneticPairs.length > 0) {
      const top = phoneticPairs[0];
      if (!tags.includes('p1_trap_similar_sound')) tags.push('p1_trap_similar_sound');
      matchedTrapPairs = [{ from: top.sourceWord, to: top.trapWord, type: 'phonetic' }];
      if (tags.length === 1) {
        primaryTag = 'p1_trap_similar_sound';
        subSkill = 'Bẫy đồng âm / cận âm Part 1';
        confidence = 0.92;
        reason = `Bẫy cận âm giữa đáp án đúng '${top.sourceWord}' (${corKey}) và phương án HS chọn '${top.trapWord}' (${selKey}).`;
      }
      if (selKey) {
        highlights.push({
          quote: top.trapWord,
          turnIndex: selKey,
          kind: 'trap',
          tooltip: `Cận âm với '${top.sourceWord}'`,
        });
      }
    }

    const sharedNouns = findExactOrStemRepeats(corText, selText);
    const selPreps = selText.toLowerCase().split(/\W+/).filter((w) => PART1_LOCATION_PREPS.has(w));
    const corPreps = corText.toLowerCase().split(/\W+/).filter((w) => PART1_LOCATION_PREPS.has(w));
    const prepDiff = selPreps.join(',') !== corPreps.join(',');

    if (sharedNouns.length > 0 || prepDiff) {
      if (prepDiff && !tags.includes('p1_wrong_location_state')) {
        tags.push('p1_wrong_location_state');
      }
      if (!tags.includes('p1_trap_right_noun_wrong_verb')) {
        tags.push('p1_trap_right_noun_wrong_verb');
      }
      if (tags.length === 1 || primaryTag === 'p1_wrong_action_gesture') {
        primaryTag = prepDiff ? 'p1_wrong_location_state' : 'p1_wrong_action_gesture';
        subSkill = 'Đúng vật thể nhưng sai động từ / giới từ';
        confidence = 0.88;
        const nounStr = sharedNouns[0]?.to ?? sharedNouns[0]?.from ?? 'vật thể trong tranh';
        reason = `Phương án (${selKey}) HS chọn nhắc đúng vật thể ('${nounStr}') nhưng sai hành động/vị trí so với tranh.`;
      }
      if (selKey && sharedNouns[0]) {
        highlights.push({
          quote: sharedNouns[0].to,
          turnIndex: selKey,
          kind: 'trap',
          tooltip: 'Nhắc đúng vật thể nhưng sai động từ/vị trí',
        });
      }
    }
  } else {
    const exp = (input.explanation ?? '').toLowerCase();
    if (/being|bị động|has been|have been/.test(exp)) {
      primaryTag = 'p1_passive_being_confusion';
      tags.push('p1_passive_being_confusion');
      confidence = 0.85;
      reason = 'Giải thích Part 1 đề cập bẫy bị động hành động (is being + V3) vs trạng thái.';
    } else if (/cận âm|đồng âm|phát âm giống|similar sound/.test(exp)) {
      primaryTag = 'p1_trap_similar_sound';
      tags.push('p1_trap_similar_sound');
      confidence = 0.85;
      reason = 'Giải thích Part 1 chỉ rõ bẫy phát âm gần giống.';
    } else {
      tags.push('p1_wrong_action_gesture', 'p1_trap_right_noun_wrong_verb');
    }
  }

  if (tags.length === 0) tags.push(primaryTag);

  return {
    error_tags: tags.slice(0, 4),
    primary_tag: primaryTag,
    sub_skill: subSkill,
    auto_confidence: confidence,
    auto_tag_reason: reason,
    diagnostic_evidence: {
      engine_version: 2,
      script_mode: selText && corText ? 'full' : scriptMode,
      selected_option: selKey,
      correct_option: corKey,
      matched_trap_pairs: matchedTrapPairs,
      script_highlights: highlights,
    },
  };
}

export function detectSuspiciousKeyConflict(params: {
  part?: number;
  promptText: string;
  promptType?: Part2PromptType;
  responses: Partial<Record<'A' | 'B' | 'C' | 'D', string>>;
  currentKey?: string | null;
  selectedOption?: string | null;
}): SuspiciousKeyConflict | null {
  const { part = 2, promptText, responses, currentKey, selectedOption } = params;
  if (part !== 2) return null;

  const cleanPrompt = (promptText ?? '').trim();
  if (!cleanPrompt || isPlaceholderListeningQuestionText(cleanPrompt)) return null;

  const curKey = String(currentKey ?? '').trim().toUpperCase() as 'A' | 'B' | 'C' | 'D';
  if (!['A', 'B', 'C'].includes(curKey)) return null;

  const curText = (responses[curKey] ?? '').trim();
  if (!curText || isPlaceholderOptionText(curText)) return null;

  const pType = params.promptType ?? detectPart2PromptType(cleanPrompt);
  const curCat = detectAnswerCategory(curText);
  const isReasonText = (txt: string, cat: Part2AnswerCategory) =>
    cat === 'reason' || /^(?:because|since|due to|to|in order to)\b/i.test(txt.trim());

  const candidateOrder: Array<'A' | 'B' | 'C'> = ['A', 'B', 'C'];
  const selUpper = String(selectedOption ?? '').trim().toUpperCase();
  // Prioritize student's picked option if multiple candidates match
  candidateOrder.sort((a, b) => (a === selUpper ? -1 : b === selUpper ? 1 : 0));

  for (const cand of candidateOrder) {
    if (cand === curKey) continue;
    const candText = (responses[cand] ?? '').trim();
    if (!candText || isPlaceholderOptionText(candText)) continue;
    const candCat = detectAnswerCategory(candText);

    let conflict = false;
    if (
      pType === 'wh_why' &&
      isReasonText(candText, candCat) &&
      (curCat === 'place' || curCat === 'time' || curCat === 'person' || curCat === 'yes_no')
    ) {
      conflict = true;
    } else if (
      pType === 'wh_where' &&
      candCat === 'place' &&
      (curCat === 'reason' || curCat === 'time' || curCat === 'yes_no')
    ) {
      conflict = true;
    } else if (
      pType === 'wh_when' &&
      candCat === 'time' &&
      (curCat === 'reason' || curCat === 'place' || curCat === 'yes_no')
    ) {
      conflict = true;
    } else if (
      pType === 'wh_who' &&
      candCat === 'person' &&
      (curCat === 'reason' || curCat === 'place' || curCat === 'time' || curCat === 'yes_no')
    ) {
      conflict = true;
    } else if (
      (pType === 'choice' || pType.startsWith('wh_')) &&
      curCat === 'yes_no' &&
      candCat !== 'yes_no' &&
      !isEchoWordTrapOnly(cleanPrompt, candText)
    ) {
      conflict = true;
    }

    if (conflict) {
      return {
        currentKey: curKey,
        suggestedOption: cand,
        promptText: cleanPrompt,
        currentKeyText: curText,
        suggestedOptionText: candText,
        studentPickedSuggested: selUpper === cand,
        reason_vi: `Câu hỏi "${cleanPrompt}" khớp trực tiếp với phương án (${cand}) "${candText}", nhưng đề đang lưu đáp án đúng là (${curKey}) "${curText}".`,
      };
    }
  }

  return null;
}

function isEchoWordTrapOnly(prompt: string, option: string): boolean {
  return findExactOrStemRepeats(prompt, option).length > 0 && detectAnswerCategory(option) === 'other';
}

function analyzePart2(
  input: ListeningAnalyzeInput,
  rawScript: string,
  scriptMode: ListeningDiagnosticEvidence['script_mode']
): ListeningDiagnosis {
  const parsed = parsePart2Script(rawScript);
  const selKey = (input.selected_option?.toUpperCase() ?? null) as 'A' | 'B' | 'C' | null;
  const corKey = (input.correct_option?.toUpperCase() ?? null) as 'A' | 'B' | 'C' | null;

  const fallbackPrompt = !isPlaceholderListeningQuestionText(input.question_text)
    ? splitPipeTeacherNote((input.question_text ?? '').trim()).englishText
    : '';
  const Q = parsed.promptText || fallbackPrompt;

  const mergedResponses: Partial<Record<'A' | 'B' | 'C', string>> = {
    ...parsed.responses,
  };
  for (const opt of ['A', 'B', 'C'] as const) {
    if (!mergedResponses[opt] && input.options?.[opt]) {
      const rawOpt = String(input.options[opt]).trim();
      if (!isPlaceholderOptionText(rawOpt)) {
        mergedResponses[opt] = splitPipeTeacherNote(rawOpt).englishText;
      }
    }
  }

  const selText = selKey ? mergedResponses[selKey] ?? '' : '';
  const corText = corKey ? mergedResponses[corKey] ?? '' : '';

  const presentOpts = (['A', 'B', 'C'] as const).filter((k) => Boolean(mergedResponses[k]));
  const missingOpts = (['A', 'B', 'C'] as const).filter((k) => !mergedResponses[k]);
  const formatOptList = (list: readonly string[]): string => {
    const wrapped = list.map((k) => `(${k})`);
    if (wrapped.length <= 1) return wrapped[0] ?? '';
    return `${wrapped.slice(0, -1).join(', ')} và ${wrapped[wrapped.length - 1]}`;
  };

  const highlights: ScriptHighlightSpan[] = [];
  const matchedTrapPairs: Array<{ from: string; to: string; type: 'repeat' | 'phonetic' }> = [];

  if (corText && corKey) {
    highlights.push({
      quote: corText,
      turnIndex: corKey,
      kind: 'answer',
      tooltip: `Đáp án đúng (${corKey})`,
    });
  }

  interface ScoredCandidate {
    tag: ErrorTagId;
    confidence: number;
    reason: string;
    subSkill: string;
  }
  const scored: ScoredCandidate[] = [];
  const pushScored = (tag: ErrorTagId, confidence: number, reason: string, subSkill: string) => {
    const existing = scored.find((s) => s.tag === tag);
    if (!existing) scored.push({ tag, confidence, reason, subSkill });
    else if (confidence > existing.confidence) {
      existing.confidence = confidence;
      existing.reason = reason;
      existing.subSkill = subSkill;
    }
  };

  const stemSpeech = classifyPart2StemSpeechAct(Q, parsed.promptType);
  const optSpeech = classifyPart2OptionSpeechAct(selText);
  const hypotheses: ListeningDiagnosticHypothesis[] = [];
  let isDoubleTrap = false;
  let doubleTrapLabelVi: string | null = null;
  let remediationTipVi: string | null = null;

  const hasEnoughToCompare = Boolean(Q && selText && (corText || presentOpts.length >= 2));
  const isAllThreeFull = Boolean(Q && presentOpts.length === 3);

  // TẦNG 0 (GUARD): Phát hiện xung đột ngữ nghĩa Đáp án Gốc TRƯỚC khi đổ lỗi cho học sinh
  const suspiciousConflict = detectSuspiciousKeyConflict({
    part: 2,
    promptText: Q,
    promptType: parsed.promptType,
    responses: mergedResponses,
    currentKey: corKey,
    selectedOption: selKey,
  });

  if (suspiciousConflict) {
    const conflictHighlights: ScriptHighlightSpan[] = [
      {
        quote: suspiciousConflict.suggestedOptionText,
        turnIndex: suspiciousConflict.suggestedOption,
        kind: 'answer',
        tooltip: `Khớp trực tiếp với câu hỏi (${suspiciousConflict.suggestedOption})`,
      },
      {
        quote: suspiciousConflict.currentKeyText,
        turnIndex: suspiciousConflict.currentKey,
        kind: 'trap',
        tooltip: `Key DB đang lưu (${suspiciousConflict.currentKey}) xung đột ngữ nghĩa`,
      },
    ];
    return {
      error_tags: [],
      primary_tag: null,
      sub_skill: 'Cảnh báo nghi vấn lệch đáp án gốc',
      auto_confidence: 0.99,
      auto_tag_reason: suspiciousConflict.reason_vi,
      diagnostic_evidence: {
        engine_version: 2,
        script_mode: isAllThreeFull ? 'full' : scriptMode,
        selected_option: selKey,
        correct_option: corKey,
        stem_speech_act: stemSpeech.act,
        selected_speech_act: optSpeech.act,
        hypotheses: [],
        remediation_tip_vi: null,
        script_highlights: conflictHighlights,
        suspicious_key_conflict: suspiciousConflict,
      },
    };
  }

  if (hasEnoughToCompare && selKey) {
    const verbEchoMismatch = detectLexicalEchoTenseMismatch(Q, selText);
    const yesNoMatch = selText.match(
      /^(yes|no|yeah|nope|sure|of course|certainly|not really)\b/i
    );
    const isChoicePrompt =
      parsed.promptType === 'choice' || stemSpeech.act === 'CHOICE_ALTERNATIVE';
    const isWhOrChoice = parsed.promptType.startsWith('wh_') || isChoicePrompt;

    // ------------------------------------------------------------------------
    // TẦNG 1: MA TRẬN CHỨC NĂNG GIAO TIẾP (COMPREHENSION / PRAGMATICS)
    // Case điển hình: POSSESSION_AVAILABILITY ("Do you have...?") + COMPLIANCE_PLEASER ("OK, that won't be a problem.")
    // ------------------------------------------------------------------------
    if (
      stemSpeech.act === 'POSSESSION_AVAILABILITY' &&
      optSpeech.act === 'COMPLIANCE_PLEASER'
    ) {
      const tailHint = stemSpeech.trailingNounPhrase
        ? ` ("${stemSpeech.trailingNounPhrase}")`
        : '';
      const anchorHighlight = stemSpeech.anchorPhrase || Q.split(/\s+/).slice(0, 3).join(' ');

      const detailPrag = `Câu hỏi mở đầu bằng "${anchorHighlight}..." mang chức năng hỏi TÌNH TRẠNG SỞ HỮU / CÓ SẴN hay chưa. Phương án (${selKey}) "${selText}" lại là câu nhận lời một YÊU CẦU / NHỜ VẢ hành động (chỉ đúng nếu băng hỏi "Can/Could you get me...?" hoặc "Please send..."). Khả năng cao HS không giữ được 3 từ đầu câu hỏi mà chỉ bắt cụm danh từ cuối câu${tailHint} rồi tự suy diễn người nói đang nhờ làm việc.`;

      pushScored(
        'p2_speech_act_mismatch',
        0.97,
        detailPrag,
        'Nhầm chức năng giao tiếp câu hỏi (Sở hữu vs Nhờ vả)'
      );
      if (selKey === 'A' || selKey === 'B') {
        pushScored(
          'trap_polite_pleaser_rush',
          0.91,
          `Chốt vội đáp án lịch sự quen tai ("${selText}") ở (${selKey}) trước khi nghe hết phương án sau.`,
          'Chốt vội đáp án vạn năng'
        );
      }
      hypotheses.push({
        rank: hypotheses.length + 1,
        layer: 'COMPREHENSION / PRAGMATICS',
        likelihood: 'highest',
        title_vi: 'Nhầm chức năng giao tiếp câu hỏi (Hỏi sở hữu/tình trạng vs Nhận lời nhờ vả)',
        detail_vi: detailPrag,
      });

      highlights.push(
        {
          quote: anchorHighlight,
          turnIndex: 'Q',
          kind: 'answer',
          tooltip: '3 từ đầu quyết định chức năng: Hỏi đã có/sẵn sàng hay chưa',
        },
        {
          quote: optSpeech.matchedPhrase ?? selText,
          turnIndex: selKey,
          kind: 'trap',
          tooltip: 'Câu nhận lời yêu cầu (lệch chức năng câu hỏi sở hữu)',
        }
      );

      const readinessTip =
        selKey === 'C'
          ? 'và kiểm tra kỹ xem câu trả lời có khớp đúng chức năng câu hỏi hay không.'
          : 'và luôn nghe hết (C) trước khi chốt các câu lịch sự quen tai.';
      remediationTipVi = `Khóa chặt 3 từ đầu câu ("${anchorHighlight}...") trong 1.5 giây đầu để phân biệt câu Hỏi tình trạng với câu Nhờ vả ("Can/Could you...?"), ${readinessTip}`;
    }

    // ------------------------------------------------------------------------
    // TẦNG 2: BẪY KÉP HÌNH THÁI, LỆCH THÌ & LỰA CHỌN A OR B (COMPREHENSION / FORM)
    // Case điển hình: "Would you like ice cream or cake?" -> (B) "Yes, I liked it."
    // ------------------------------------------------------------------------
    if (isChoicePrompt && yesNoMatch && verbEchoMismatch) {
      isDoubleTrap = true;
      doubleTrapLabelVi =
        'Dính bẫy kép (Sai chức năng câu hỏi + Lặp từ lệch thì)';

      const choicePairText = stemSpeech.choiceOptions
        ? `"${stemSpeech.choiceOptions[0]} or ${stemSpeech.choiceOptions[1]}"`
        : 'A or B';
      const pronounTxt = verbEchoMismatch.hasAnaphoricPronoun && verbEchoMismatch.pronounWord
        ? ` + đại từ "${verbEchoMismatch.pronounWord}"`
        : '';

      const doubleDetail =
        `(1) Sai chức năng câu hỏi: Câu chứa lựa chọn ${choicePairText}` +
        `${stemSpeech.isPoliteOfferChoice ? ' (ẩn bên trong lời mời lịch sự "Would you like...")' : ''} buộc chọn 1 trong 2 hoặc từ chối cả hai, KHÔNG trả lời bằng "${yesNoMatch[1]}". ` +
        `(2) Lặp gốc từ lệch thì: Phương án (${selKey}) lặp lại gốc từ '${verbEchoMismatch.stemWord}' ↔ '${verbEchoMismatch.optionWord}' ở Thì quá khứ đơn${pronounTxt} (mang nghĩa đã trải nghiệm trước đó), hoàn toàn lệch thì với lời mời hiện tại.`;

      pushScored(
        'p2_complex_stem_type',
        0.99,
        doubleDetail,
        'Câu hỏi lựa chọn A or B (sai chức năng) + Lặp gốc từ lệch thì'
      );
      pushScored(
        'trap_inappropriate_yes_no',
        0.96,
        `Câu hỏi lựa chọn ${choicePairText} không trả lời bằng '${yesNoMatch[1]}'.`,
        'Bẫy Yes/No cho câu lựa chọn Or'
      );
      pushScored(
        'trap_lexical_echo',
        0.95,
        `Phương án (${selKey}) lặp lại gốc từ '${verbEchoMismatch.stemWord}' → '${verbEchoMismatch.optionWord}'.`,
        'Bẫy lặp gốc từ khác nghĩa / thì'
      );
      pushScored(
        'trap_tense_pronoun_shift',
        0.94,
        `Lệch thì quá khứ '${verbEchoMismatch.optionWord}'${verbEchoMismatch.pronounWord ? ` và đại từ '${verbEchoMismatch.pronounWord}'` : ''} so với lời mời hiện tại.`,
        'Bẫy lệch thì / sai đại từ'
      );
      matchedTrapPairs.push({
        from: verbEchoMismatch.stemWord,
        to: verbEchoMismatch.optionWord,
        type: 'repeat',
      });

      hypotheses.push({
        rank: hypotheses.length + 1,
        layer: 'COMPREHENSION / FORM',
        likelihood: 'highest',
        title_vi: 'Dính bẫy kép: Trả lời Yes/No cho câu lựa chọn A or B + Lặp gốc từ lệch thì quá khứ',
        detail_vi: doubleDetail,
      });

      highlights.push(
        {
          quote: verbEchoMismatch.stemWord,
          turnIndex: 'Q',
          kind: 'trap',
          tooltip: `Động từ gốc ở lời mời hiện tại (bị biến thành '${verbEchoMismatch.optionWord}')`,
        },
        {
          quote: yesNoMatch[1],
          turnIndex: selKey,
          kind: 'trap',
          tooltip: `Câu lựa chọn (${choicePairText}) không trả lời bằng Yes/No`,
        },
        {
          quote: verbEchoMismatch.optionWord,
          turnIndex: selKey,
          kind: 'trap',
          tooltip: 'Lặp gốc từ & lùi sang thì quá khứ đơn',
        }
      );

      if (!remediationTipVi) {
        remediationTipVi =
          'Khi nghe "Would you like...", phải chờ nửa sau câu xem có "or" hay không: có "or" là câu Lựa chọn (gạch thẳng Yes/No). Đồng thời loại ngay phương án lặp gốc từ ở thì quá khứ ("liked it").';
      }
    } else if (isWhOrChoice && yesNoMatch) {
      // Yes/No trap on Wh- or Choice (kèm root_cause câu hỏi đặc biệt hoặc từ để hỏi)
      if (isChoicePrompt) {
        pushScored(
          'p2_complex_stem_type',
          0.95,
          `Câu hỏi lựa chọn ${stemSpeech.choiceOptions ? `"${stemSpeech.choiceOptions[0]} or ${stemSpeech.choiceOptions[1]}"` : 'A or B'} nhưng chọn '${yesNoMatch[1]}'.`,
          'Lúng túng câu lựa chọn A or B'
        );
      } else {
        pushScored(
          'p2_wh_misheard',
          0.93,
          `Lỡ từ để hỏi ${getPromptTypeLabelVi(parsed.promptType)} ở đầu câu nên bị kéo sang đáp án Yes/No.`,
          'Lỡ từ để hỏi đầu câu Wh-'
        );
      }
      pushScored(
        'trap_inappropriate_yes_no',
        0.98,
        `Câu hỏi dạng ${getPromptTypeLabelVi(parsed.promptType)} nhưng HS chọn phương án (${selKey}) mở đầu bằng '${yesNoMatch[1]}'.`,
        'Bẫy Yes/No cho câu hỏi Wh-/Choice'
      );
      hypotheses.push({
        rank: hypotheses.length + 1,
        layer: 'COMPREHENSION / FORM',
        likelihood: 'highest',
        title_vi: isChoicePrompt
          ? `Chọn '${yesNoMatch[1]}' cho câu hỏi lựa chọn 'A or B'`
          : `Chọn '${yesNoMatch[1]}' cho câu hỏi thông tin Wh-`,
        detail_vi: isChoicePrompt
          ? `Câu hỏi yêu cầu chọn giữa hai phương án${stemSpeech.choiceOptions ? ` ("${stemSpeech.choiceOptions[0]}" hoặc "${stemSpeech.choiceOptions[1]}")` : ''}, không thể trả lời bằng '${yesNoMatch[1]}'.`
          : `Câu hỏi ${getPromptTypeLabelVi(parsed.promptType)} đòi hỏi thông tin cụ thể, đáp án mở đầu '${yesNoMatch[1]}' ở (${selKey}) chắc chắn sai.`,
      });
      highlights.push({
        quote: yesNoMatch[1],
        turnIndex: selKey,
        kind: 'trap',
        tooltip: `Câu hỏi ${getPromptTypeLabelVi(parsed.promptType)} không trả lời bằng '${yesNoMatch[1]}'`,
      });
    } else if (verbEchoMismatch) {
      // Lexical echo + tense/pronoun mismatch on non-Yes/No case
      const echoDetail = `Bẫy lặp gốc từ kèm lệch thì: câu hỏi dùng '${verbEchoMismatch.stemWord}' (hiện tại/tương lai) nhưng (${selKey}) lặp lại '${verbEchoMismatch.optionWord}' ở thì quá khứ${verbEchoMismatch.pronounWord ? ` + '${verbEchoMismatch.pronounWord}'` : ''}.`;
      matchedTrapPairs.push({
        from: verbEchoMismatch.stemWord,
        to: verbEchoMismatch.optionWord,
        type: 'repeat',
      });
      pushScored(
        'trap_lexical_echo',
        0.96,
        echoDetail,
        'Bẫy lặp gốc từ & lệch thì'
      );
      pushScored(
        'trap_tense_pronoun_shift',
        0.92,
        `Đáp án (${selKey}) dùng '${verbEchoMismatch.optionWord}' lệch thì/chủ ngữ so với câu hỏi.`,
        'Bẫy lệch thì / sai đại từ'
      );
      hypotheses.push({
        rank: hypotheses.length + 1,
        layer: 'COMPREHENSION / FORM',
        likelihood: 'highest',
        title_vi: `Bẫy lặp gốc từ lệch thì ('${verbEchoMismatch.stemWord}' → '${verbEchoMismatch.optionWord}')`,
        detail_vi: echoDetail,
      });
      highlights.push(
        {
          quote: verbEchoMismatch.stemWord,
          turnIndex: 'Q',
          kind: 'trap',
          tooltip: `Gốc từ bị lặp ở phương án (${selKey})`,
        },
        {
          quote: verbEchoMismatch.optionWord,
          turnIndex: selKey,
          kind: 'trap',
          tooltip: `Lặp từ gốc & lệch sang quá khứ`,
        }
      );
    }

    // ------------------------------------------------------------------------
    // 2. Bẫy cụm động từ / từ đa nghĩa & Bẫy lặp từ chung (Phrasal Verb vs Literal / Exact Repeat)
    // ------------------------------------------------------------------------
    const phrasalTrap = detectPhrasalVerbPolysemyTrap(Q, selText, corText);
    if (phrasalTrap) {
      matchedTrapPairs.push({
        from: phrasalTrap.phrasalQuote,
        to: phrasalTrap.trapWordQuote,
        type: 'repeat',
      });
      const paraphraseClause = phrasalTrap.paraphraseQuote
        ? ` Đáp án đúng (${corKey}) diễn đạt tương đương bằng '${phrasalTrap.paraphraseQuote}'.`
        : '';
      const posNote = phrasalTrap.usedAsDifferentPos
        ? ` dùng '${phrasalTrap.trapContextQuote}' như danh từ/nghĩa khác`
        : ` dùng từ '${phrasalTrap.trapContextQuote}' với nghĩa khác`;
      const phrasalReason =
        `Sập bẫy lặp âm nhưng khác nghĩa/từ loại: Câu hỏi dùng cụm động từ '${phrasalTrap.phrasalQuote}' (${phrasalTrap.meaningVi}), còn phương án (${selKey})${posNote} để gài người nghe bắt từ đơn lẻ.${paraphraseClause}`;

      pushScored(
        'p2_key_vocab_phrasal',
        0.98,
        phrasalReason,
        'Hổng cụm động từ / Từ đa nghĩa then chốt'
      );
      pushScored(
        'trap_lexical_echo',
        0.95,
        `Phương án (${selKey}) lặp lại từ đơn lẻ '${phrasalTrap.trapWordQuote}' từ cụm động từ '${phrasalTrap.phrasalQuote}'.`,
        'Bẫy lặp từ khác nghĩa / từ loại'
      );
      hypotheses.push({
        rank: hypotheses.length + 1,
        layer: 'COMPREHENSION / FORM',
        likelihood: 'highest',
        title_vi: `Bẫy lặp âm khác nghĩa ('${phrasalTrap.phrasalQuote}' vs '${phrasalTrap.trapContextQuote}')`,
        detail_vi: phrasalReason,
      });
      highlights.push(
        {
          quote: phrasalTrap.phrasalQuote,
          turnIndex: 'Q',
          kind: 'trap',
          tooltip: `Cụm động từ '${phrasalTrap.phrasalQuote}' (${phrasalTrap.meaningVi})`,
        },
        {
          quote: phrasalTrap.trapWordQuote,
          turnIndex: selKey,
          kind: 'trap',
          tooltip: `Lặp âm '${phrasalTrap.trapWordQuote}' nhưng khác nghĩa / khác từ loại`,
        }
      );
      if (phrasalTrap.paraphraseQuote && corKey) {
        highlights.push({
          quote: phrasalTrap.paraphraseQuote,
          turnIndex: corKey,
          kind: 'answer',
          tooltip: `Diễn đạt tương đương (Paraphrase) của '${phrasalTrap.phrasalQuote}'`,
        });
      }
    } else {
      const corStems = new Set(extractContentTokens(corText).map((t) => t.stem));
      const exactRepeats = findExactOrStemRepeats(Q, selText).filter(
        (r) => !corStems.has(stemEnglishWord(r.from))
      );
      if (exactRepeats.length > 0 && !verbEchoMismatch) {
        const top = exactRepeats[0];
        matchedTrapPairs.push({ from: top.from, to: top.to, type: 'repeat' });
        const repeatReason = `Phương án (${selKey}) HS chọn lặp lại từ '${top.to}' (cùng gốc với '${top.from}' trong câu hỏi).`;
        pushScored(
          'trap_lexical_echo',
          0.95,
          repeatReason,
          'Bẫy lặp từ / cùng gốc từ'
        );
        hypotheses.push({
          rank: hypotheses.length + 1,
          layer: 'COMPREHENSION / FORM',
          likelihood: hypotheses.length === 0 ? 'highest' : 'high',
          title_vi: `Sập bẫy lặp từ ('${top.from}' ↔ '${top.to}')`,
          detail_vi: repeatReason,
        });
        highlights.push(
          {
            quote: top.from,
            turnIndex: 'Q',
            kind: 'trap',
            tooltip: `Từ bị lặp lại ở phương án (${selKey})`,
          },
          {
            quote: top.to,
            turnIndex: selKey,
            kind: 'trap',
            tooltip: `Lặp từ '${top.from}' trong câu hỏi`,
          }
        );
      }
    }

    // ------------------------------------------------------------------------
    // 3. Bẫy phát âm gần giống (đồng âm / cận âm)
    // ------------------------------------------------------------------------
    const phoneticPairs = findPhoneticTrapPairs(Q, selText);
    if (phoneticPairs.length > 0) {
      const top = phoneticPairs[0];
      matchedTrapPairs.push({ from: top.sourceWord, to: top.trapWord, type: 'phonetic' });
      const phonReason = `Bẫy phát âm gần giống: câu hỏi có '${top.sourceWord}', HS bị kéo sang '${top.trapWord}' ở phương án (${selKey}).`;
      pushScored(
        'trap_similar_sound',
        0.93,
        phonReason,
        'Bẫy đồng âm / cận âm Part 2'
      );
      hypotheses.push({
        rank: hypotheses.length + 1,
        layer: 'LISTENING / PROCESSING',
        likelihood: hypotheses.length === 0 ? 'highest' : 'high',
        title_vi: `Bẫy cận âm ('${top.sourceWord}' vs '${top.trapWord}')`,
        detail_vi: phonReason,
      });
      highlights.push(
        {
          quote: top.sourceWord,
          turnIndex: 'Q',
          kind: 'trap',
          tooltip: `Từ gốc gây bẫy cận âm với '${top.trapWord}'`,
        },
        {
          quote: top.trapWord,
          turnIndex: selKey,
          kind: 'trap',
          tooltip: `Phát âm gần giống '${top.sourceWord}' trong câu hỏi`,
        }
      );
    }

    // ------------------------------------------------------------------------
    // 4. Nghe nhầm loại câu hỏi Wh-
    // ------------------------------------------------------------------------
    const selCat = detectAnswerCategory(selText);
    const isWhMismatch =
      (parsed.promptType === 'wh_why' && (selCat === 'place' || selCat === 'time' || selCat === 'person')) ||
      (parsed.promptType === 'wh_where' && (selCat === 'time' || selCat === 'person')) ||
      (parsed.promptType === 'wh_when' && (selCat === 'place' || selCat === 'person')) ||
      (parsed.promptType === 'wh_who' && (selCat === 'time' || selCat === 'place'));

    if (isWhMismatch) {
      const whReason = `Câu hỏi hỏi ${getPromptTypeLabelVi(parsed.promptType)} nhưng HS chọn phương án (${selKey}) trả lời cho ${getCategoryLabelVi(selCat)} ('${selText}').`;
      pushScored(
        'p2_wh_misheard',
        0.92,
        whReason,
        'Nghe nhầm từ để hỏi Wh-'
      );
      hypotheses.push({
        rank: hypotheses.length + 1,
        layer: 'LISTENING / PROCESSING',
        likelihood: hypotheses.length === 0 ? 'highest' : 'high',
        title_vi: `Nghe nhầm từ để hỏi (${getPromptTypeLabelVi(parsed.promptType)} → ${getCategoryLabelVi(selCat)})`,
        detail_vi: whReason,
      });
      highlights.push({
        quote: selText,
        turnIndex: selKey,
        kind: 'trap',
        tooltip: `Trả lời lệch loại câu hỏi (thuộc nhóm ${getCategoryLabelVi(selCat)})`,
      });
    }

    // ------------------------------------------------------------------------
    // 5. Bỏ lỡ câu trả lời gián tiếp
    // ------------------------------------------------------------------------
    if (corText && isIndirectPart2Answer(parsed.promptType, corText)) {
      pushScored(
        'p2_indirect_response',
        0.9,
        `Đáp án đúng (${corKey}) là câu trả lời gián tiếp ('${corText}'), HS chưa quen cách trả lời không đi thẳng vào câu hỏi.`,
        'Câu trả lời gián tiếp / vòng vo'
      );
    }

    // ------------------------------------------------------------------------
    // TẦNG 3 (LISTENING / PROCESSING): Nghe lướt mất liên từ 'or' không nhấn trọng âm
    // ------------------------------------------------------------------------
    if (
      isChoicePrompt &&
      yesNoMatch &&
      (selKey === 'A' || selKey === 'B')
    ) {
      hypotheses.push({
        rank: hypotheses.length + 1,
        layer: 'LISTENING / PROCESSING',
        likelihood: 'high',
        title_vi: "Nghe lướt mất liên từ không nhấn trọng âm 'or' ở giữa câu",
        detail_vi: `Với câu mở đầu lịch sự "${stemSpeech.anchorPhrase || 'Would you like'}...", liên từ 'or' thường được đọc lướt/yếu giọng. Nếu chỉ nghe đầu câu mà lỡ 'or', não bộ sẽ mặc định đây là câu mời Yes/No thông thường.`,
      });
    }

    // ------------------------------------------------------------------------
    // TẦNG 4 (PROCESS): Tâm lý chốt vội "đáp án vạn năng nghe thuận tai" ở (A)/(B)
    // ------------------------------------------------------------------------
    const isShortYesPhrase = /^(?:yes|no|sure|ok|okay),?\s+(?:i|we|it|that)\b/i.test(selText) && selText.split(/\s+/).length <= 6;
    if (
      (selKey === 'A' || selKey === 'B') &&
      (optSpeech.act === 'COMPLIANCE_PLEASER' || isShortYesPhrase)
    ) {
      const targetLaterMsg =
        corKey === 'C' || (selKey === 'A' && corKey === 'B')
          ? ` trước khi kịp nghe và xử lý tới phương án (${corKey})`
          : '';
      pushScored(
        'trap_polite_pleaser_rush',
        optSpeech.act === 'COMPLIANCE_PLEASER' ? 0.89 : 0.82,
        `Chốt vội đáp án lịch sự quen tai ("${selText}") ở (${selKey})${targetLaterMsg}.`,
        'Bẫy chốt vội đáp án vạn năng'
      );
      hypotheses.push({
        rank: hypotheses.length + 1,
        layer: 'PROCESS',
        likelihood: optSpeech.act === 'COMPLIANCE_PLEASER' ? 'high' : 'possible',
        title_vi: `Chốt vội "đáp án vạn năng nghe thuận tai" ở ngay phương án (${selKey})`,
        detail_vi: `Sập bẫy tâm lý khi thấy phương án lịch sự, quen tai ("${selText}") đặt ở (${selKey}): chốt vội đáp án${targetLaterMsg}, đặc biệt khi chưa khóa chặt 3 từ mở đầu câu hỏi.`,
      });
    }

    // 6. Phủ định / Câu hỏi đuôi / Trần thuật (tách sạch khỏi Liên tưởng chủ đề)
    if (scored.length === 0) {
      if (
        parsed.promptType === 'negative' ||
        parsed.promptType === 'tag' ||
        parsed.promptType === 'statement'
      ) {
        const polReason = `Câu mở đầu dạng ${getPromptTypeLabelVi(parsed.promptType)}; phương án (${selKey}) đánh lạc hướng theo ngữ cảnh/cực tính.`;
        pushScored(
          'p2_complex_stem_type',
          0.84,
          polReason,
          'Câu hỏi phủ định / đuôi / trần thuật'
        );
        hypotheses.push({
          rank: hypotheses.length + 1,
          layer: 'COMPREHENSION / PRAGMATICS',
          likelihood: 'high',
          title_vi: `Lúng túng dạng câu hỏi đặc biệt (${getPromptTypeLabelVi(parsed.promptType)})`,
          detail_vi: polReason,
        });
      } else {
        const assocReason = `Phương án (${selKey}) đánh lạc hướng theo ngữ cảnh/từ liên tưởng cùng chủ đề.`;
        pushScored(
          'trap_topic_association',
          0.78,
          assocReason,
          'Bẫy liên tưởng cùng chủ đề'
        );
        hypotheses.push({
          rank: hypotheses.length + 1,
          layer: 'COMPREHENSION / PRAGMATICS',
          likelihood: 'high',
          title_vi: 'Bẫy từ liên tưởng cùng chủ đề',
          detail_vi: assocReason,
        });
      }
      highlights.push({
        quote: selText,
        turnIndex: selKey,
        kind: 'trap',
        tooltip: 'Phương án nhiễu cùng chủ đề',
      });
    }
  } else {
    // Trường hợp 2: Partial script / ghi chú sư phạm sau dấu | / fallback explanation
    const exp = [input.explanation ?? '', parsed.scriptTeacherNote ?? '']
      .filter(Boolean)
      .join('\n');
    const expLower = exp.toLowerCase();

    if (corText && isIndirectPart2Answer(parsed.promptType, corText)) {
      pushScored(
        'p2_indirect_response',
        0.86,
        `Đáp án đúng (${corKey ?? '?'}) là câu trả lời gián tiếp ('${corText}').`,
        'Câu trả lời gián tiếp'
      );
    }

    // Quét riêng đoạn mô tả của selected_option trong explanation (nếu có)
    const selScopedRe = selKey
      ? new RegExp(`\\(${selKey}\\)[^\\n(]{0,140}`, 'i')
      : null;
    const selScopedText = selScopedRe ? exp.match(selScopedRe)?.[0] ?? exp : exp;
    const scopedLower = selScopedText.toLowerCase();

    if (/lặp từ|lặp lại|repeat/.test(scopedLower)) {
      pushScored(
        'trap_lexical_echo',
        0.86,
        `Ghi chú Script chỉ rõ phương án (${selKey ?? '?'}) dính bẫy lặp từ.`,
        'Bẫy lặp từ'
      );
    } else if (/đồng âm|cận âm|phát âm giống|similar sound|homophone/.test(scopedLower)) {
      pushScored(
        'trap_similar_sound',
        0.86,
        `Ghi chú Script chỉ rõ phương án (${selKey ?? '?'}) dính bẫy đồng âm/cận âm.`,
        'Bẫy đồng âm / cận âm'
      );
    } else if (/yes\/no|không dùng (?:yes|no)/.test(scopedLower)) {
      pushScored(
        'trap_inappropriate_yes_no',
        0.88,
        `Ghi chú Script chỉ rõ lỗi chọn Yes/No cho câu hỏi Wh-.`,
        'Bẫy Yes/No'
      );
    } else if (/sai wh|nhầm từ để hỏi|trả lời cho (?:when|where|who|why|how)/.test(scopedLower)) {
      pushScored(
        'p2_wh_misheard',
        0.85,
        `Ghi chú Script chỉ rõ lỗi nghe nhầm từ để hỏi Wh-.`,
        'Nghe nhầm từ để hỏi'
      );
    } else if (/gián tiếp|từ chối cả hai|vòng vo|ngụ ý|indirect/.test(expLower)) {
      pushScored(
        'p2_indirect_response',
        0.86,
        corText
          ? `Đáp án đúng (${corKey ?? '?'}: "${corText}") là câu trả lời gián tiếp.`
          : 'Ghi chú Script chỉ rõ đáp án đúng là câu trả lời gián tiếp.',
        'Câu trả lời gián tiếp'
      );
    }

    if (scored.length === 0) {
      const honestMissingMsg =
        presentOpts.length > 0 && missingOpts.length > 0
          ? `Đã nhận diện được nội dung ${formatOptList(presentOpts)}, nhưng ô Script của câu này đang thiếu text của ${formatOptList(missingOpts)} để so sánh bẫy cận âm/lặp từ.`
          : !Q && presentOpts.length === 3
            ? 'Đã có 3 phương án (A), (B), (C), nhưng ô Script đang thiếu câu hỏi gốc (Stem) để đối chiếu bẫy với câu hỏi.'
            : 'Ô Script của câu này chưa có nội dung của (A), (B) và (C) để so sánh bẫy cận âm/lặp từ.';
      pushScored(
        parsed.promptType === 'negative' ||
          parsed.promptType === 'tag' ||
          parsed.promptType === 'choice'
          ? 'p2_complex_stem_type'
          : 'trap_topic_association',
        0.58,
        honestMissingMsg,
        missingOpts.length > 0 ? 'Thiếu phương án trong Script' : 'Phản xạ Part 2'
      );
    }
  }

  // Ưu tiên 1 Nguyên nhân gốc (root_cause) mạnh nhất làm primary_tag ở vị trí đầu,
  // các thẻ còn lại xếp thuần theo confidence giảm dần để không bị root_cause thứ yếu (0.90) đẩy bay các bẫy chính (0.94–0.96).
  const byConfidenceDesc = [...scored].sort((a, b) => b.confidence - a.confidence);
  const topRoot = byConfidenceDesc.find(
    (s) => ERROR_TAXONOMY[s.tag]?.dimension === 'root_cause'
  );
  const top = topRoot ?? byConfidenceDesc[0];
  const primaryDisplay = byConfidenceDesc[0];
  const orderedScored = topRoot
    ? [topRoot, ...byConfidenceDesc.filter((s) => s.tag !== topRoot.tag)]
    : byConfidenceDesc;
  const hasRealContentMissingNote =
    missingOpts.length > 0 &&
    !top.reason.includes('đang thiếu text của') &&
    !top.reason.includes('chưa có nội dung của (A)');

  const noteMissing =
    hasRealContentMissingNote
      ? presentOpts.length > 0
        ? ` (Đã nhận diện ${formatOptList(presentOpts)}, nhưng ô Script đang thiếu text của ${formatOptList(missingOpts)} để đối chiếu đầy đủ bẫy cận âm/lặp từ).`
        : ' (Ô Script đang thiếu nội dung (A), (B) và (C)).'
      : '';

  const rankedHypotheses = hypotheses.map((h, idx) => ({ ...h, rank: idx + 1 }));
  if (!remediationTipVi) {
    if (
      scored.some(
        (s) => s.tag === 'trap_lexical_echo' || s.tag === 'trap_similar_sound'
      )
    ) {
      remediationTipVi =
        'Trong Part 2, phương án lặp lại y nguyên từ/âm vừa nghe trong câu hỏi thường là bẫy gài nghĩa khác. Hãy nắm ý cả cụm từ (như cụm động từ) và ưu tiên phương án diễn đạt lại bằng từ đồng nghĩa/hành động tương ứng!';
    } else if (scored.some((s) => s.tag === 'trap_inappropriate_yes_no')) {
      remediationTipVi =
        'Với câu hỏi Wh- hoặc câu lựa chọn có "or", hãy loại ngay mọi phương án mở đầu bằng Yes/No/Sure.';
    } else if (top.tag === 'p2_wh_misheard') {
      remediationTipVi =
        'Khóa chặt từ để hỏi trong 1 giây đầu tiên (Who/Where/When/Why/How) để loại nhanh các phương án trả lời lệch loại thông tin.';
    } else if (isAllThreeFull && corText) {
      remediationTipVi =
        parsed.promptType === 'choice'
          ? 'Tập bắt liên từ "or" ở giữa câu và loại ngay mọi đáp án mở đầu Yes/No hoặc lặp từ gốc câu hỏi.'
          : isIndirectPart2Answer(parsed.promptType, corText)
            ? 'Khi không nghe thấy câu trả lời trực diện, hãy loại thẳng 2 câu bẫy lặp từ/sai loại hỏi — phương án gián tiếp hợp ngữ cảnh còn lại là đáp án đúng.'
            : selKey === 'A' || selKey === 'B'
              ? 'Khóa chặt 2–3 từ đầu câu hỏi (Wh- / trợ động từ) và tránh chốt vội ở (A)/(B) trước khi nghe hết (C).'
              : 'Khóa chặt 2–3 từ đầu câu hỏi (Wh- / trợ động từ) và đối chiếu ý nghĩa trọn câu thay vì bám vào từ lặp quen tai.';
    }
  }

  return {
    error_tags: orderedScored.slice(0, 4).map((s) => s.tag),
    primary_tag: top.tag,
    sub_skill: primaryDisplay.subSkill,
    auto_confidence: primaryDisplay.confidence,
    auto_tag_reason: `${primaryDisplay.reason}${noteMissing}`,
    diagnostic_evidence: {
      engine_version: 2,
      script_mode: isAllThreeFull
        ? 'full'
        : scriptMode === 'fallback_explanation'
          ? 'fallback_explanation'
          : 'partial',
      selected_option: selKey,
      correct_option: corKey,
      stem_speech_act: Q ? getStemSpeechActLabelVi(stemSpeech.act) : null,
      selected_speech_act: selText ? optSpeech.act : null,
      is_double_trap: isDoubleTrap,
      double_trap_label_vi: doubleTrapLabelVi,
      hypotheses: rankedHypotheses.length > 0 ? rankedHypotheses : undefined,
      remediation_tip_vi: remediationTipVi,
      matched_trap_pairs: matchedTrapPairs.length > 0 ? matchedTrapPairs : undefined,
      script_highlights: highlights,
    },
  };
}

function analyzePart34(
  input: ListeningAnalyzeInput,
  rawScript: string,
  scriptMode: ListeningDiagnosticEvidence['script_mode']
): ListeningDiagnosis {
  const turns = parsePart34Script(rawScript);
  const qText = (input.question_text ?? '').trim();
  const qLower = qText.toLowerCase();
  const selKey = (input.selected_option?.toUpperCase() ?? null) as 'A' | 'B' | 'C' | 'D' | null;
  const corKey = (input.correct_option?.toUpperCase() ?? null) as 'A' | 'B' | 'C' | 'D' | null;
  const selText = selKey ? String(input.options?.[selKey] ?? '').trim() : '';
  const corText = corKey ? String(input.options?.[corKey] ?? '').trim() : '';
  const replays = Math.max(0, Math.round(input.audio_replay_count ?? 0));

  const highlights: ScriptHighlightSpan[] = [];

  interface ScoredCandidate {
    tag: ErrorTagId;
    confidence: number;
    reason: string;
    subSkill: string;
  }
  const scored: ScoredCandidate[] = [];
  const pushScored = (tag: ErrorTagId, confidence: number, reason: string, subSkill: string) => {
    const existing = scored.find((s) => s.tag === tag);
    if (!existing) scored.push({ tag, confidence, reason, subSkill });
    else if (confidence > existing.confidence) {
      existing.confidence = confidence;
      existing.reason = reason;
      existing.subSkill = subSkill;
    }
  };

  // 1. Dạng đặc thù: Graphic / Implied Meaning
  if (
    /look at the (?:graphic|map|chart|table|schedule|list|directory|diagram|floor plan)/i.test(
      qLower
    )
  ) {
    pushScored(
      'p34_graphic_or_implied',
      0.96,
      'Câu hỏi yêu cầu kết hợp thông tin nghe với bảng biểu/hình ảnh.',
      'Câu hỏi bảng biểu (Graphic)'
    );
  }
  if (
    qText.includes('"') ||
    qText.includes('“') ||
    /imply when|mean when|why does the (?:man|woman|speaker) say/i.test(qLower)
  ) {
    pushScored(
      'p34_graphic_or_implied',
      0.96,
      'Câu hỏi ngụ ý (Implied Meaning): cần hiểu mục đích giao tiếp của câu trích dẫn thay vì dịch nghĩa đen.',
      'Câu hỏi ngụ ý (Implied Meaning)'
    );
  }

  let targetSpeaker: 'man' | 'woman' | null = null;
  let selectedFoundInSpeaker: 'man' | 'woman' | null = null;
  let pivotWord: string | null = null;
  let answerPositionBucket: 'start_25' | 'middle_50' | 'end_25' | null = null;

  if (turns.length > 0) {
    const selectedMatch = selText
      ? locateOptionInScript(selText, turns)
      : { bestTurn: null, overlapScore: 0, matchedTokens: [], positionRatio: null };
    const correctMatch = corText
      ? locateOptionInScript(corText, turns)
      : { bestTurn: null, overlapScore: 0, matchedTokens: [], positionRatio: null };

    // Also locate via evidence_sentence if provided (helpful when correct answer is paraphrased)
    const evidenceMatch = input.evidence_sentence?.trim()
      ? locateOptionInScript(input.evidence_sentence, turns)
      : null;
    const effectiveCorrectTurn =
      correctMatch.overlapScore >= 0.25
        ? correctMatch.bestTurn
        : evidenceMatch?.bestTurn ?? correctMatch.bestTurn;

    if (effectiveCorrectTurn) {
      const answerQuote =
        correctMatch.matchedTokens.length > 0 && correctMatch.bestTurn === effectiveCorrectTurn
          ? correctMatch.matchedTokens.join(' ')
          : input.evidence_sentence?.trim() || effectiveCorrectTurn.text;
      highlights.push({
        quote:
          effectiveCorrectTurn.text.toLowerCase().includes(answerQuote.toLowerCase())
            ? answerQuote
            : effectiveCorrectTurn.text,
        turnIndex: effectiveCorrectTurn.turnIndex,
        kind: 'answer',
        tooltip: `Bằng chứng đáp án đúng (${corKey ?? '?'})`,
      });
    }

    // 2. Nghe nhầm Người nói (Riêng Part 3)
    if (input.part === 3 && selText) {
      const asksSpeakers = /\b(?:speakers|both|they|conversation)\b/i.test(qLower);
      if (!asksSpeakers) {
        if (/\b(?:woman|she|her)\b/i.test(qLower) && !/\b(?:man|he|him)\b/i.test(qLower)) {
          targetSpeaker = 'woman';
        } else if (/\b(?:man|he|him)\b/i.test(qLower) && !/\b(?:woman|she|her)\b/i.test(qLower)) {
          targetSpeaker = 'man';
        }
      }

      if (targetSpeaker) {
        const otherSpeaker: 'man' | 'woman' = targetSpeaker === 'woman' ? 'man' : 'woman';
        const targetTurns = turns.filter((t) => t.speakerGender === targetSpeaker);
        const otherTurns = turns.filter((t) => t.speakerGender === otherSpeaker);

        if (targetTurns.length > 0 && otherTurns.length > 0) {
          const targetMatch = locateOptionInScript(selText, targetTurns);
          const otherMatch = locateOptionInScript(selText, otherTurns);

          if (
            otherMatch.overlapScore >= 0.35 &&
            otherMatch.overlapScore > targetMatch.overlapScore * 1.5 &&
            otherMatch.bestTurn
          ) {
            selectedFoundInSpeaker = otherSpeaker;
            const targetVi = targetSpeaker === 'woman' ? 'Nữ' : 'Nam';
            const otherVi = otherSpeaker === 'woman' ? 'Nữ' : 'Nam';
            const tokensStr = otherMatch.matchedTokens.slice(0, 4).join(', ');
            pushScored(
              'p34_wrong_speaker',
              0.93,
              `Câu hỏi hỏi về người ${targetVi}, nhưng thông tin '${tokensStr}' trong phương án (${selKey}) HS chọn lại do người ${otherVi} (${otherMatch.bestTurn.speakerRaw}) nói ở lượt thoại #${otherMatch.bestTurn.turnIndex + 1}.`,
              'Nghe nhầm người nói (Nam/Nữ)'
            );
            highlights.push({
              quote: otherMatch.bestTurn.text,
              turnIndex: otherMatch.bestTurn.turnIndex,
              kind: 'wrong_speaker',
              tooltip: `Ý HS chọn thuộc về người ${otherVi} (${otherMatch.bestTurn.speakerRaw}), không phải người ${targetVi}`,
            });
          }
        }
      }
    }

    // 3. Bẫy Đảo chiều / Thay đổi ý định (Contrast Reversal)
    if (selectedMatch.bestTurn && selectedMatch.overlapScore >= 0.25) {
      const selTurn = selectedMatch.bestTurn;
      const corTurn = effectiveCorrectTurn;
      let detectedPivot: { word: string; turnIndex: number } | null = null;

      // Case A: Same turn — pivot appears after selected token
      const sameTurnPivot = findContrastPivot(selTurn.text);
      if (sameTurnPivot) {
        const firstSelTok = selectedMatch.matchedTokens[0]?.toLowerCase() ?? '';
        const tokIdx = firstSelTok ? selTurn.text.toLowerCase().indexOf(firstSelTok) : -1;
        if (tokIdx >= 0 && tokIdx < sameTurnPivot.index) {
          detectedPivot = { word: sameTurnPivot.word, turnIndex: selTurn.turnIndex };
        }
      }

      // Case B: Next turn (or turn containing correct answer) has a contrast pivot
      if (!detectedPivot && corTurn && corTurn.turnIndex >= selTurn.turnIndex && corTurn.turnIndex <= selTurn.turnIndex + 2) {
        for (let idx = selTurn.turnIndex; idx <= corTurn.turnIndex; idx++) {
          const p = findContrastPivot(turns[idx].text);
          if (p) {
            // Avoid matching pivot at the start before selected token in the same turn
            if (idx === selTurn.turnIndex && idx === corTurn.turnIndex) {
              const firstSelTok = selectedMatch.matchedTokens[0]?.toLowerCase() ?? '';
              const tokIdx = firstSelTok ? turns[idx].text.toLowerCase().indexOf(firstSelTok) : -1;
              if (tokIdx >= p.index) continue;
            }
            detectedPivot = { word: p.word, turnIndex: idx };
            break;
          }
        }
      }

      if (detectedPivot) {
        pivotWord = detectedPivot.word;
        const tokensStr = selectedMatch.matchedTokens.slice(0, 3).join(', ');
        pushScored(
          'p34_trap_contrast_pivot',
          0.92,
          `HS chọn phương án (${selKey}) nhắc tới '${tokensStr}' xuất hiện TRƯỚC từ đảo chiều '${detectedPivot.word}'; thông tin cuối cùng đã thay đổi ngay sau đó.`,
          'Bẫy đảo chiều (but / actually / instead)'
        );
        for (const tok of selectedMatch.matchedTokens.slice(0, 2)) {
          highlights.push({
            quote: tok,
            turnIndex: selTurn.turnIndex,
            kind: 'trap',
            tooltip: `Ý cũ xuất hiện trước từ đảo chiều '${detectedPivot.word}'`,
          });
        }
        highlights.push({
          quote: detectedPivot.word,
          turnIndex: detectedPivot.turnIndex,
          kind: 'pivot',
          tooltip: 'Từ nối đảo chiều (thay đổi ý định/kế hoạch)',
        });
        // Also highlight "instead" if present in the same pivot turn and different from primary pivotWord
        if (
          detectedPivot.word.toLowerCase() !== 'instead' &&
          /\binstead\b/i.test(turns[detectedPivot.turnIndex].text)
        ) {
          highlights.push({
            quote: 'instead',
            turnIndex: detectedPivot.turnIndex,
            kind: 'pivot',
            tooltip: 'Từ nhấn mạnh phương án thay thế',
          });
        }
      }
    }

    // 4. Bẫy Từ nguyên văn vs Lỗi Paraphrase
    if (
      selectedMatch.bestTurn &&
      selectedMatch.overlapScore >= 0.35 &&
      selectedMatch.overlapScore > correctMatch.overlapScore + 0.12 &&
      !scored.some((s) => s.tag === 'p34_wrong_speaker' || s.tag === 'p34_trap_contrast_pivot')
    ) {
      const tokensStr = selectedMatch.matchedTokens.slice(0, 4).join(', ');
      pushScored(
        'p34_trap_verbatim_word',
        0.91,
        `HS bị hút theo từ nguyên văn '${tokensStr}' phát ra trong băng ở phương án (${selKey}), trong khi đáp án đúng (${corKey}) được diễn đạt lại (paraphrase).`,
        'Bẫy từ nguyên văn trong Script'
      );
      for (const tok of selectedMatch.matchedTokens.slice(0, 2)) {
        highlights.push({
          quote: tok,
          turnIndex: selectedMatch.bestTurn.turnIndex,
          kind: 'trap',
          tooltip: 'Từ nguyên văn trong băng dùng làm bẫy kéo sang đáp án sai',
        });
      }
    }

    if (corText && correctMatch.overlapScore < 0.3) {
      pushScored(
        'p34_paraphrase_miss',
        0.88,
        `Đáp án đúng (${corKey}) sử dụng cách diễn đạt lại (paraphrase) khác với từ nguyên văn trong script.`,
        'Không bắt được Paraphrase'
      );
    }

    // 5. Mất dấu theo vị trí đoạn băng (Opening 25% vs Ending 25%)
    const pos =
      effectiveCorrectTurn?.positionRatio ??
      (input.order_in_group === 0 ? 0.15 : input.order_in_group === 2 ? 0.85 : 0.5);

    answerPositionBucket =
      pos <= 0.3 ? 'start_25' : pos >= 0.7 ? 'end_25' : 'middle_50';

    const isOpeningQuestion =
      pos <= 0.3 ||
      /where (?:is|are|does|most likely)|who (?:most likely|is the)|main purpose|what is the (?:purpose|topic|problem)/i.test(
        qLower
      );
    const isEndingQuestion =
      pos >= 0.7 ||
      /(?:probably|likely)\s+do\s+next|ask\s+.+\s+to\s+do|offer\s+to\s+do|what will .+ do next/i.test(
        qLower
      );

    if (isOpeningQuestion && (pos <= 0.3 || replays >= 2 || input.order_in_group === 0)) {
      const turnNum = (effectiveCorrectTurn?.turnIndex ?? 0) + 1;
      pushScored(
        'p34_missed_opening',
        replays >= 2 || !input.selected_option ? 0.86 : 0.82,
        `Đáp án nằm ở 25–30% đầu đoạn băng (lượt thoại #${turnNum}); HS có dấu hiệu chưa đọc xong câu hỏi trong 8 giây trước khi băng chạy.`,
        'Lỡ đầu băng (Đọc trước 8s chậm)'
      );
    } else if (isEndingQuestion) {
      const turnNum = (effectiveCorrectTurn?.turnIndex ?? Math.max(0, turns.length - 1)) + 1;
      pushScored(
        'p34_lost_track_ending',
        0.85,
        `Đáp án nằm ở đoạn cuối bài nghe (lượt thoại #${turnNum}, câu hỏi hành động tiếp theo); HS bị mất tập trung hoặc đuối nhịp ở cuối đoạn.`,
        'Mất dấu đoạn cuối / Hành động tiếp theo'
      );
    }
  } else {
    // Fallback when no script is available
    const exp = (input.explanation ?? '').toLowerCase();
    if (/paraphras|đồng nghĩa|diễn đạt lại|=/.test(exp)) {
      pushScored(
        'p34_paraphrase_miss',
        0.84,
        'Giải thích chỉ rõ đáp án đúng sử dụng cách diễn đạt lại (paraphrase).',
        'Bẫy Paraphrasing Nghe'
      );
    }
    if (/(?:probably|likely)\s+do\s+next|offer\s+to\s+do/.test(qLower)) {
      pushScored(
        'p34_lost_track_ending',
        0.78,
        'Câu hỏi về hành động tiếp theo ở cuối đoạn băng.',
        'Mất dấu đoạn cuối'
      );
    }
  }

  if (scored.length === 0) {
    pushScored(
      'p34_missed_opening',
      replays >= 2 ? 0.78 : 0.62,
      replays >= 2
        ? `Nghe lại ${replays} lượt — có dấu hiệu hụt nhịp đọc trước 8s.`
        : 'Chưa có Audio Script đầy đủ cho câu Part 3–4 này — nên dán script để chẩn đoán chính xác loại bẫy.',
      'Đọc trước câu hỏi (8s) & Bắt ý chính'
    );
  }

  // Ưu tiên 1 Nguyên nhân gốc (root_cause) mạnh nhất làm primary_tag, giữ nguyên thứ tự confidence cho các bẫy thành phần
  const byConfidenceDesc = [...scored].sort((a, b) => b.confidence - a.confidence);
  const topRoot = byConfidenceDesc.find(
    (s) => ERROR_TAXONOMY[s.tag]?.dimension === 'root_cause'
  );
  const top = topRoot ?? byConfidenceDesc[0];
  const primaryDisplay = byConfidenceDesc[0];
  const orderedScored = topRoot
    ? [topRoot, ...byConfidenceDesc.filter((s) => s.tag !== topRoot.tag)]
    : byConfidenceDesc;

  return {
    error_tags: orderedScored.slice(0, 4).map((s) => s.tag),
    primary_tag: top.tag,
    sub_skill: primaryDisplay.subSkill,
    auto_confidence: primaryDisplay.confidence,
    auto_tag_reason: primaryDisplay.reason,
    diagnostic_evidence: {
      engine_version: 2,
      script_mode: turns.length > 0 ? 'full' : scriptMode,
      selected_option: selKey,
      correct_option: corKey,
      target_speaker: targetSpeaker,
      selected_found_in_speaker: selectedFoundInSpeaker,
      answer_position_bucket: answerPositionBucket,
      pivot_word: pivotWord,
      script_highlights: highlights,
    },
  };
}

/**
 * Entry point duy nhất cho chẩn đoán lỗi Listening (Part 1–4) dựa trên Audio Script.
 */
export function analyzeListeningError(
  input: ListeningAnalyzeInput
): ListeningDiagnosis {
  const resolved = resolveListeningScript(input, input.groupQuestions);
  const scriptMode: ListeningDiagnosticEvidence['script_mode'] =
    resolved.source === 'explanation_fallback'
      ? 'fallback_explanation'
      : resolved.script
        ? 'full'
        : 'partial';

  if (input.part === 1) {
    return analyzePart1(input, resolved.script, scriptMode);
  }
  if (input.part === 2) {
    return analyzePart2(input, resolved.script, scriptMode);
  }
  return analyzePart34(input, resolved.script, scriptMode);
}
