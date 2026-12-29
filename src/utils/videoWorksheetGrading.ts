import { videoPrompt, videoTruthToken } from './videoTrueFalse';
import type {
  VideoWorksheetAnswerKeyEntry,
  VideoWorksheetAnswerKeyMap,
  VideoWorksheetGradeMap,
  VideoWorksheetGradeStatus,
  VideoWorksheetGradingTier,
  VideoWorksheetQuestionGrade,
  VideoWorksheetQuestionKind,
} from '../types/videoWorksheet';
import {
  buildWorksheetAuthorLayout,
  stripWorksheetAnswerMarker,
  worksheetAnchor,
  type InlineAnswerLayout,
} from './videoWorksheetInlineAnswers';
import { parseVideoWorksheetMarkdown } from './videoWorksheetMarkdown';

const CHOICE_LETTER_RE =
  /^(?:\(([a-f])\)(?:\s|$)|\[([a-f])\](?:\s|$)|([a-f])(?:\.|[):]|\s*[-–—])(?:\s|$))/i;
const BARE_CHOICE_RE = /^[a-f]$/i;
const THOUSANDS_NUMBER_RE = /^[£$€]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;

export function normalizeVideoMcqToken(raw: string | null | undefined): string {
  const collapsed = String(raw ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!collapsed) return '';
  const trimmed = collapsed.replace(/[.,;:!?]+$/, '').trim();
  const normalized = THOUSANDS_NUMBER_RE.test(trimmed) ? trimmed.replace(/,/g, '') : trimmed;
  switch (normalized) {
    case 't':
      return 'true';
    case 'f':
      return 'false';
    case 'y':
      return 'yes';
    case 'n':
      return 'no';
    case 'ng':
    case 'not-given':
    case 'not_given':
      return 'not given';
    default:
      return normalized;
  }
}

export function extractVideoMcqChoiceLetter(raw: string | null | undefined): string | null {
  const collapsed = String(raw ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!collapsed) return null;
  const match = CHOICE_LETTER_RE.exec(collapsed);
  if (match) {
    return match[1] ?? match[2] ?? match[3] ?? null;
  }
  if (BARE_CHOICE_RE.test(collapsed)) {
    return collapsed;
  }
  return null;
}

const TWO_WORD_PHRASAL_VERBS = new Set([
  'go on',
  'go through',
  'fight against',
  'give up',
  'look for',
  'take part',
  'put on',
  'get over',
  'set up',
  'carry out',
  'work out',
  'give away',
  'find out',
  'turn on',
  'turn off',
  'look after',
  'run out',
]);

const STOPWORDS_FOR_NEAR = new Set([
  'a', 'an', 'the', 'of', 'in', 'on', 'at', 'to', 'for', 'with', 'from', 'by', 'and', 'or', 'that', 'is', 'are', 'was', 'were',
]);

const NEGATION_TOKENS = new Set([
  'not', 'never', 'no', 'none', 'nothing', 'neither', 'nor',
  "don't", "doesn't", "didn't", "isn't", "aren't", "wasn't", "weren't", "can't", "cannot", "won't", "wouldn't",
]);

function cleanPromptForVariant(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/\[\[answer(?::[1-9]\d{0,2}(?::image)?)?\]\]/g, '')
    .replace(/[*_`]/g, '')
    .replace(/^(?:(?:câu|q)\s*)?\d{1,2}\s*[.):\-]\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.,;:!?…]+$/, '')
    .trim();
}

/**
 * Derives exact full-phrase equivalents from slash-choice collocation prompts such as:
 * - "give / do your time" + key "give" -> ["give your time"]
 * - "fight against / do a physical challenge" + key "do" -> ["do a physical challenge"]
 * - "go on / raise a journey" + key "go on" -> ["go on a journey"]
 * - "give / go through chemotherapy" + key "go through" -> ["go through chemotherapy"]
 * - "go through / fight against cancer" + key "fight against" -> ["fight against cancer"]
 * - "go on / raise money" + key "raise" -> ["raise money"]
 * Never matches substrings or wrong options; every derived phrase requires full exact equality.
 */
export function derivePromptEquivalentVariants(
  questionPrompt: string | null | undefined,
  correctAnswer: string | null | undefined
): string[] {
  const normKey = normalizeVideoMcqToken(correctAnswer);
  if (!normKey || !questionPrompt?.trim()) return [];
  const cleaned = cleanPromptForVariant(questionPrompt);
  const slashIdx = cleaned.indexOf(' / ');
  if (slashIdx <= 0) return [];

  const leftNorm = normalizeVideoMcqToken(cleaned.slice(0, slashIdx));
  const rightNorm = normalizeVideoMcqToken(cleaned.slice(slashIdx + 3));
  if (!leftNorm || !rightNorm) return [];

  const variants: string[] = [];

  // Case 1: Key matches the start of the RIGHT side (e.g. "give / go through chemotherapy", key = "go through")
  if (rightNorm.startsWith(`${normKey} `)) {
    const leftWords = leftNorm.split(/\s+/).filter(Boolean);
    if (leftWords.length <= 3) {
      variants.push(rightNorm);
    }
  }

  // Case 2: Key matches the LEFT side (or ends LEFT side) (e.g. "give / do your time", key = "give")
  if (leftNorm === normKey || leftNorm.endsWith(` ${normKey}`)) {
    const rightWords = rightNorm.split(/\s+/).filter(Boolean);
    if (rightWords.length >= 2) {
      const twoWord = `${rightWords[0]} ${rightWords[1]}`;
      const dropCount = rightWords.length >= 3 && TWO_WORD_PHRASAL_VERBS.has(twoWord) ? 2 : 1;
      if (rightWords.length > dropCount) {
        const suffix = rightWords.slice(dropCount).join(' ');
        const prefix =
          leftNorm === normKey
            ? ''
            : `${leftNorm.slice(0, leftNorm.length - normKey.length).trim()} `;
        const built = `${prefix}${normKey} ${suffix}`.replace(/\s+/g, ' ').trim();
        if (built && built !== normKey) {
          variants.push(built);
        }
      }
    }
  }

  return Array.from(new Set(variants));
}

function hasNegationConflict(a: string, b: string): boolean {
  const tokensA = new Set(a.split(/\s+/).filter(Boolean));
  const tokensB = new Set(b.split(/\s+/).filter(Boolean));
  let negA = false;
  let negB = false;
  for (const t of tokensA) if (NEGATION_TOKENS.has(t)) negA = true;
  for (const t of tokensB) if (NEGATION_TOKENS.has(t)) negB = true;
  return negA !== negB;
}

function stripLeadingArticle(text: string): string {
  return text.replace(/^(?:a|an|the)\s+/i, '').trim();
}

export interface VideoObjectiveMatchResult {
  matched: boolean;
  matchType: 'exact' | 'variant' | 'near' | 'none';
  matchedVariant?: string;
}

/**
 * Precision-first objective matcher supporting:
 * - exact match (MCQ letter, True/False/NG, numbers with thousands commas, slash/pipe alternatives)
 * - variant match (explicit accepted_variants or exact collocation phrase derived from slash-choice prompt)
 * - near match (flagged for teacher review, NEVER auto-marked correct; checks negation conflict!)
 */
export function matchVideoObjectiveAnswer(
  studentAnswer: string | null | undefined,
  correctAnswer: string | null | undefined,
  options?: {
    questionPrompt?: string | null;
    acceptedVariants?: readonly string[] | null;
  }
): VideoObjectiveMatchResult {
  const stuRaw = String(studentAnswer ?? '').trim();
  const keyRaw = String(correctAnswer ?? '').trim();
  if (!stuRaw || !keyRaw) return { matched: false, matchType: 'none' };

  if (options?.questionPrompt && videoPrompt(options.questionPrompt).type) {
    const choice = videoTruthToken(stuRaw.split('\n', 1)[0]);
    return choice && choice === videoTruthToken(keyRaw)
      ? { matched: true, matchType: 'exact', matchedVariant: keyRaw }
      : { matched: false, matchType: 'none' };
  }

  const normStu = normalizeVideoMcqToken(stuRaw);
  const stuLetter = extractVideoMcqChoiceLetter(stuRaw);

  if (normStu === normalizeVideoMcqToken(keyRaw)) {
    return { matched: true, matchType: 'exact', matchedVariant: keyRaw };
  }

  const keyTokens = keyRaw
    .split(/[|/]/)
    .map((part) => part.trim())
    .filter(Boolean);

  for (const part of keyTokens) {
    const normKey = normalizeVideoMcqToken(part);
    if (!normKey) continue;
    if (normStu === normKey) {
      return { matched: true, matchType: 'exact', matchedVariant: part };
    }
    if (BARE_CHOICE_RE.test(normKey) && stuLetter === normKey) {
      return { matched: true, matchType: 'exact', matchedVariant: part };
    }
    const keyLetter = extractVideoMcqChoiceLetter(part);
    if (keyLetter && BARE_CHOICE_RE.test(normStu) && keyLetter === normStu) {
      return { matched: true, matchType: 'exact', matchedVariant: part };
    }
  }

  // Explicit teacher-configured variants
  const explicitVariants = options?.acceptedVariants ?? [];
  for (const v of explicitVariants) {
    const normV = normalizeVideoMcqToken(v);
    if (normV && normStu === normV) {
      return { matched: true, matchType: 'variant', matchedVariant: v };
    }
  }

  // Derived collocation / choice-completion phrases (exact full-string equality only!)
  const prompt = options?.questionPrompt ?? '';
  if (prompt) {
    for (const part of keyTokens) {
      const derived = derivePromptEquivalentVariants(prompt, part);
      for (const d of derived) {
        if (normStu === d) {
          return { matched: true, matchType: 'variant', matchedVariant: d };
        }
      }
    }

    // Optional leading article match ONLY when the prompt already has an article right before a blank
    if (/\b(?:a|an|the)\s+_{3,}/i.test(prompt)) {
      const stuNoArt = stripLeadingArticle(normStu);
      for (const part of keyTokens) {
        const keyNoArt = stripLeadingArticle(normalizeVideoMcqToken(part));
        if (stuNoArt && keyNoArt && stuNoArt === keyNoArt) {
          return { matched: true, matchType: 'variant', matchedVariant: part };
        }
      }
    }
  }

  // Near-match detection (NEVER matched=true; used to highlight items for teacher review)
  if (
    !normStu.includes(' / ') &&
    !hasNegationConflict(normStu, normalizeVideoMcqToken(keyRaw))
  ) {
    const stuContent = normStu
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOPWORDS_FOR_NEAR.has(w));
    for (const part of keyTokens) {
      const normPart = normalizeVideoMcqToken(part);
      if (BARE_CHOICE_RE.test(normPart) || MCQ_HINT_TOKENS.has(normPart)) continue;
      if (hasNegationConflict(normStu, normPart)) continue;
      const keyContent = normPart
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !STOPWORDS_FOR_NEAR.has(w));
      if (stuContent.length === 0 || keyContent.length === 0) continue;
      const stuSet = new Set(stuContent);
      const keySet = new Set(keyContent);
      const overlap = keyContent.filter((w) => stuSet.has(w)).length;
      const stuMatchesAllKey = overlap === keySet.size && keySet.size >= 1;
      const keyMatchesAllStu =
        stuContent.every((w) => keySet.has(w)) && stuContent.length >= 1 && stuContent.length / keySet.size >= 0.45;
      if (stuMatchesAllKey || keyMatchesAllStu) {
        return { matched: false, matchType: 'near', matchedVariant: part };
      }
    }
  }

  return { matched: false, matchType: 'none' };
}

/**
 * Matches a student's video worksheet answer against an objective key (MCQ, True/False,
 * short fill-in / numeric / slash-separated alternatives, explicit variants, or derived collocations).
 * Mirrors PostgreSQL `video_worksheet_internal.match_mcq_answer_with_context`.
 */
export function matchVideoMcqAnswer(
  studentAnswer: string | null | undefined,
  correctAnswer: string | null | undefined,
  questionPrompt?: string | null,
  acceptedVariants?: readonly string[] | null
): boolean {
  return matchVideoObjectiveAnswer(studentAnswer, correctAnswer, {
    questionPrompt,
    acceptedVariants,
  }).matched;
}

export function classifyVideoQuestionGradingTier(params: {
  kind: VideoWorksheetQuestionKind;
  correctAnswer: string;
  questionPrompt?: string | null;
  acceptedVariants?: readonly string[] | null;
  explicitTier?: VideoWorksheetGradingTier;
  isImageSlot?: boolean;
}): VideoWorksheetGradingTier {
  if (params.explicitTier) return params.explicitTier;
  if (params.isImageSlot) return 'creative';
  const clean = params.correctAnswer.trim();
  if (!clean) return 'creative';

  const hasVariants =
    (params.acceptedVariants?.length ?? 0) > 0 ||
    /[|/]/.test(clean) ||
    (params.questionPrompt ? derivePromptEquivalentVariants(params.questionPrompt, clean).length > 0 : false);
  if (hasVariants) return 'variant';

  const wordCount = clean.split(/\s+/).filter(Boolean).length;
  const isShortDeterministic =
    !clean.includes('\n') &&
    !/[.?!]$/.test(clean) &&
    wordCount >= 1 &&
    wordCount <= 4 &&
    clean.length <= 40;

  if (params.kind === 'mcq' || isShortDeterministic) {
    return 'exact';
  }
  return 'semantic';
}

const MCQ_HINT_TOKENS = new Set(['true', 'false', 'yes', 'no', 'not given', 't', 'f', 'y', 'n', 'ng']);

function classifyParsedKeyToken(rawAnswer: string, forcedKind?: VideoWorksheetQuestionKind): VideoWorksheetAnswerKeyEntry {
  const clean = rawAnswer.trim();
  if (forcedKind) {
    return { kind: forcedKind, correct_answer: clean };
  }
  if (!clean || clean.includes('\n')) {
    return { kind: 'open', correct_answer: clean };
  }
  const rawTokens = clean
    .split(/[|/]/)
    .map((part) => part.trim())
    .filter(Boolean);
  const normalizedTokens = rawTokens
    .map((part) => normalizeVideoMcqToken(part))
    .filter(Boolean);
  const looksClassicMcq =
    normalizedTokens.length > 0 &&
    normalizedTokens.every(
      (token) =>
        BARE_CHOICE_RE.test(token) ||
        MCQ_HINT_TOKENS.has(token) ||
        /^[a-f](?:\s*[-–—.):]\s*.+)$/i.test(clean)
    );
  const looksShortObjective =
    rawTokens.length > 0 &&
    !/[.?!]$/.test(clean) &&
    rawTokens.every((token) => {
      if (!token || token.length > 40 || /[.?!]/.test(token)) return false;
      const words = token.split(/\s+/).filter(Boolean);
      return words.length >= 1 && words.length <= 3;
    });
  return {
    kind: looksClassicMcq || looksShortObjective ? 'mcq' : 'open',
    correct_answer: clean,
  };
}

function normalizeParsedEntry(rawText: string, forcedKind?: VideoWorksheetQuestionKind): VideoWorksheetAnswerKeyEntry {
  const entry = classifyParsedKeyToken(rawText, forcedKind);
  if (entry.kind === 'mcq' && /^[a-f]$/i.test(entry.correct_answer)) {
    entry.correct_answer = entry.correct_answer.toUpperCase();
  }
  return entry;
}

function parseExplicitTag(rawBody: string): { kind?: VideoWorksheetQuestionKind; text: string } {
  const trimmed = rawBody.trim();
  const tagMatch = /^\[(?:(tự\s*luận|tu\s*luan|open|essay)|(trắc\s*nghiệm|trac\s*nghiem|mcq))\]\s*(.*)$/i.exec(trimmed);
  if (!tagMatch) return { text: trimmed };
  if (tagMatch[1]) return { kind: 'open', text: tagMatch[3].trim() };
  return { kind: 'mcq', text: tagMatch[3].trim() };
}

export interface WorksheetSlotMeta {
  section: number | null;
  sub: string | null;
  label: string;
}

export interface WorksheetSlotSections {
  bySectionSub: Map<string, number[]>;
  bySection: Map<number, number[]>;
  bySlot: Map<number, WorksheetSlotMeta>;
  hasStructure: boolean;
}

function cleanSectionProbeText(raw: string): string {
  return stripWorksheetAnswerMarker(raw)
    .replace(/\[\[answer(?::[1-9]\d{0,2}(?::image)?)?\]\]/g, '')
    .trim();
}

function detectWorksheetSectionHeading(rawHeading: string): number | null {
  const clean = cleanSectionProbeText(rawHeading);
  const match = /^(?:(?:part|section|exercise|task|activity|phần|bài)\s+)?(\d{1,2})\b(?:\s*[.):\-–—]|\s+\S|$)/i.exec(clean);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isInteger(num) && num >= 1 && num <= 99 ? num : null;
}

function detectWorksheetSubLetter(
  rawLine: string,
  currentSub: string | null,
  fromHeading = false
): { letter: string; text: string } | null {
  const clean = cleanSectionProbeText(rawLine);
  if (!clean) return null;

  const boldMatch = /^(?:\*\*|__|`)([a-h])(?:\*\*|__|`)(?:\s*[.):\-–—]?\s+.*|\s*)$/i.exec(clean);
  if (boldMatch) {
    return { letter: boldMatch[1].toLowerCase(), text: clean };
  }

  const punctMatch = /^([a-h])\s*[.):\-–—](?:\s+.*|$)/i.exec(clean);
  if (punctMatch) {
    return { letter: punctMatch[1].toLowerCase(), text: clean };
  }

  if (fromHeading) {
    const headingLetterMatch = /^([a-h])(?:\s+.*|$)/i.exec(clean);
    if (headingLetterMatch) {
      return { letter: headingLetterMatch[1].toLowerCase(), text: clean };
    }
  }

  // Bare lowercase sub-letter before a capitalized instruction (e.g. "a Work in pairs.", "b Watch again.")
  const bareMatch = /^([a-h])\s+[A-ZÀ-Ỹ0-9“"‘'(]/.exec(clean);
  if (bareMatch) {
    const letter = bareMatch[1];
    if (letter === 'a' && currentSub === null) {
      return { letter, text: clean };
    }
    if (currentSub !== null) {
      const diff = letter.charCodeAt(0) - currentSub.charCodeAt(0);
      if (diff >= 1 && diff <= 2) {
        return { letter, text: clean };
      }
    }
  }

  return null;
}

function normalizeColumnTitle(raw: string): string {
  return cleanSectionProbeText(raw)
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Maps each answer slot index (`0..N-1`) to its top-level worksheet section number and
 * sub-section letter (`a`–`h`) from worksheet Markdown + resolved `InlineAnswerLayout`.
 */
export function extractWorksheetSlotSections(
  instructions: string,
  layout: InlineAnswerLayout | null | undefined
): WorksheetSlotSections {
  const bySectionSub = new Map<string, number[]>();
  const bySection = new Map<number, number[]>();
  const bySlot = new Map<number, WorksheetSlotMeta>();

  if (!instructions.trim() || !layout || layout.slots.size === 0) {
    return { bySectionSub, bySection, bySlot, hasStructure: false };
  }

  const blocks = parseVideoWorksheetMarkdown(instructions);
  let currentSection: number | null = null;
  let currentSub: string | null = null;
  let pendingSubs: Array<{ letter: string; text: string }> = [];

  const assignSlots = (slotIndexes: readonly number[], section: number | null, sub: string | null) => {
    if (!slotIndexes.length) return;
    const label =
      section !== null && sub !== null
        ? `${section}${sub}`
        : section !== null
          ? String(section)
          : sub ?? '';
    for (const idx of slotIndexes) {
      bySlot.set(idx, { section, sub, label });
      if (section !== null) {
        const secList = bySection.get(section) ?? [];
        secList.push(idx);
        bySection.set(section, secList);
        if (sub !== null) {
          const key = `${section}:${sub}`;
          const subList = bySectionSub.get(key) ?? [];
          subList.push(idx);
          bySectionSub.set(key, subList);
        }
      } else if (sub !== null) {
        const key = `:${sub}`;
        const subList = bySectionSub.get(key) ?? [];
        subList.push(idx);
        bySectionSub.set(key, subList);
      }
    }
  };

  blocks.forEach((block, b) => {
    if (block.kind === 'heading') {
      const sec = detectWorksheetSectionHeading(block.text);
      if (sec !== null) {
        currentSection = sec;
        currentSub = null;
        pendingSubs = [];
      } else {
        const sub = detectWorksheetSubLetter(block.text, currentSub, true);
        if (sub) {
          currentSub = sub.letter;
          pendingSubs.push(sub);
        }
      }
      const hSlots = layout.slots.get(worksheetAnchor.heading(b));
      if (hSlots?.length) {
        assignSlots(hSlots.map((s) => s.index), currentSection, currentSub);
        pendingSubs = [];
      }
      return;
    }

    if (block.kind === 'paragraph') {
      block.text.split('\n').forEach((line, l) => {
        const sub = detectWorksheetSubLetter(line, currentSub, false);
        if (sub) {
          currentSub = sub.letter;
          pendingSubs.push(sub);
        }
        const lineSlots = layout.slots.get(worksheetAnchor.line(b, l));
        if (lineSlots?.length) {
          assignSlots(lineSlots.map((s) => s.index), currentSection, currentSub);
          pendingSubs = [];
        }
      });
      return;
    }

    if (block.kind === 'list') {
      block.items.forEach((_, i) => {
        const itemSlots = layout.slots.get(worksheetAnchor.item(b, i));
        if (itemSlots?.length) {
          assignSlots(itemSlots.map((s) => s.index), currentSection, currentSub);
          pendingSubs = [];
        }
      });
      return;
    }

    if (block.kind === 'image') {
      const figSlots = layout.slots.get(worksheetAnchor.image(b));
      if (figSlots?.length) {
        assignSlots(figSlots.map((s) => s.index), currentSection, currentSub);
        pendingSubs = [];
      }
      return;
    }

    if (block.kind === 'table') {
      const columnSlots: Array<{ colIndex: number; title: string; slotIndexes: number[] }> = [];
      for (let c = 0; c < block.columns.length; c += 1) {
        const slotIndexes: number[] = [];
        for (let r = 0; r < block.rows.length; r += 1) {
          const cellSlots = layout.slots.get(worksheetAnchor.cell(b, r, c));
          if (cellSlots?.length) {
            for (const s of cellSlots) slotIndexes.push(s.index);
          }
        }
        if (slotIndexes.length > 0) {
          columnSlots.push({
            colIndex: c,
            title: normalizeColumnTitle(block.columns[c] ?? ''),
            slotIndexes,
          });
        }
      }

      if (!columnSlots.length) return;

      if (columnSlots.length >= 2 && pendingSubs.length > 1) {
        const colBoundSub = new Map<number, string>();
        const usedSubs = new Set<number>();

        // Pass 1: match pending sub-section prompt containing normalized column title
        pendingSubs.forEach((sub, sIdx) => {
          const lowerSub = sub.text.toLowerCase();
          const matchedCol = columnSlots.find(
            (col) => !colBoundSub.has(col.colIndex) && col.title.length >= 3 && lowerSub.includes(col.title)
          );
          if (matchedCol) {
            colBoundSub.set(matchedCol.colIndex, sub.letter);
            usedSubs.add(sIdx);
          }
        });

        // Pass 2: bind remaining pending subs left-to-right to remaining answer columns
        const remainingSubs = pendingSubs.filter((_, sIdx) => !usedSubs.has(sIdx));
        let rIdx = 0;
        for (const col of columnSlots) {
          if (colBoundSub.has(col.colIndex)) continue;
          const fallbackSub = remainingSubs[rIdx] ?? pendingSubs[pendingSubs.length - 1];
          if (fallbackSub) {
            colBoundSub.set(col.colIndex, fallbackSub.letter);
            rIdx += 1;
          }
        }

        for (const col of columnSlots) {
          const subLetter = colBoundSub.get(col.colIndex) ?? currentSub;
          assignSlots(col.slotIndexes, currentSection, subLetter);
          if (subLetter) currentSub = subLetter;
        }
        pendingSubs = [];
      } else {
        const allSlots = columnSlots
          .flatMap((col) => col.slotIndexes)
          .sort((a, bIdx) => a - bIdx);
        assignSlots(allSlots, currentSection, currentSub);
        pendingSubs = [];
      }
    }
  });

  return {
    bySectionSub,
    bySection,
    bySlot,
    hasStructure: bySection.size > 0 || bySectionSub.size > 0,
  };
}

interface ParsedAnswerSection {
  sectionNumber: number | null;
  subLetters: string[];
  isAnswersWillVary: boolean;
  isPossibleAnswers: boolean;
  rawLines: string[];
}

interface ParsedNumberedItem {
  num: number;
  text: string;
}

const ANSWERS_VARY_RE = /^(?:answers?\s+(?:will|may)\s+vary|students['’]?\s+own\s+answers?|open\s+answers?)\.?\s*$/i;
const POSSIBLE_ANSWERS_RE = /^(?:possible|suggested|sample|model|example)\s+answers?\s*[:\-–—.]?\s*(.*)$/i;
const SECTION_HEADING_MD_RE = /^#{1,6}\s+(?:(?:part|section|exercise|task|activity|phần|bài)\s+)?(\d{1,2})\b(?:\s*[.):\-–—]|\s+\S|$)/i;
const SECTION_HEADING_PREFIX_RE = /^(?:part|section|exercise|task|activity|phần|bài)\s+(\d{1,2})\b(?:\s*[.):\-–—]|\s+\S|$)/i;
const SECTION_HEADING_CAPS_RE = /^(\d{1,2})\s+[A-ZÀ-Ỹ][A-ZÀ-Ỹ0-9\s&/\-]{3,}$/;
const COMBINED_SEC_SUB_RE =
  /^(\d{1,2})([a-h])(?:\s*[.):\-]\s*|\s+(?=\d{1,2}\b|possible\b|suggested\b|sample\b|model\b|example\b|answers?\s+(?:will|may)\s+vary|$))\s*(.*)$/i;
const SUB_RANGE_RE =
  /^(?:\*\*|__)?([a-h])\s*[-–—,&]\s*([a-h])(?:\*\*|__)?(?:\s*[.):])?(?:\s+(.*))?$/;
const SUB_SINGLE_STANDALONE_RE = /^(?:\*\*|__)?([a-h])(?:\*\*|__)?\s*[:.)]?\s*$/;
const SUB_SINGLE_PUNCT_RE = /^(?:\*\*|__)?([a-h])(?:\*\*|__)?\s*[.):]\s*(.*)$/i;
const SUB_SINGLE_BARE_RE = /^([a-h])\s+(\S.*)$/;
const SUB_BARE_BODY_RE =
  /^(?:\d{1,2}(?:\s|[.):\-])|(?:possible|suggested|sample|model|example)\s+answers?\b|answers?\s+(?:will|may)\s+vary\b|students['’]?\s+own\s+answers?\b)/i;

function matchSingleSubHeader(line: string): { letter: string; trailing: string } | null {
  const standalone = SUB_SINGLE_STANDALONE_RE.exec(line);
  if (standalone) {
    return { letter: standalone[1].toLowerCase(), trailing: '' };
  }
  const punct = SUB_SINGLE_PUNCT_RE.exec(line);
  if (punct) {
    return { letter: punct[1].toLowerCase(), trailing: punct[2] ?? '' };
  }
  const bare = SUB_SINGLE_BARE_RE.exec(line);
  if (bare && SUB_BARE_BODY_RE.test(bare[2])) {
    return { letter: bare[1].toLowerCase(), trailing: bare[2] };
  }
  return null;
}

function expandSubRange(start: string, end: string): string[] {
  const s = start.toLowerCase().charCodeAt(0);
  const e = end.toLowerCase().charCodeAt(0);
  if (e < s || e - s > 7) return [start.toLowerCase(), end.toLowerCase()];
  const out: string[] = [];
  for (let c = s; c <= e; c += 1) {
    out.push(String.fromCharCode(c));
  }
  return out;
}

function isStructuredTeacherBookInput(lines: readonly string[]): boolean {
  return lines.some((line) => {
    if (
      SECTION_HEADING_MD_RE.test(line) ||
      SECTION_HEADING_PREFIX_RE.test(line) ||
      SECTION_HEADING_CAPS_RE.test(line) ||
      COMBINED_SEC_SUB_RE.test(line) ||
      ANSWERS_VARY_RE.test(line) ||
      POSSIBLE_ANSWERS_RE.test(line)
    ) {
      return true;
    }
    const subRange = SUB_RANGE_RE.exec(line);
    if (subRange) return true;
    if (matchSingleSubHeader(line)) {
      return true;
    }
    return false;
  });
}

function parseAnswerSections(lines: readonly string[]): ParsedAnswerSection[] {
  const blocks: ParsedAnswerSection[] = [];
  let currentSection: number | null = null;
  let currentBlock: ParsedAnswerSection | null = null;

  const ensureBlock = (sec: number | null, subLetters: string[]): ParsedAnswerSection => {
    const block: ParsedAnswerSection = {
      sectionNumber: sec,
      subLetters,
      isAnswersWillVary: false,
      isPossibleAnswers: false,
      rawLines: [],
    };
    blocks.push(block);
    currentBlock = block;
    return block;
  };

  const applyTrailingText = (block: ParsedAnswerSection, trailing: string) => {
    const trimmed = trailing.trim();
    if (!trimmed) return;
    if (ANSWERS_VARY_RE.test(trimmed)) {
      block.isAnswersWillVary = true;
      return;
    }
    const possMatch = POSSIBLE_ANSWERS_RE.exec(trimmed);
    if (possMatch) {
      block.isPossibleAnswers = true;
      if (possMatch[1]?.trim()) block.rawLines.push(possMatch[1].trim());
      return;
    }
    block.rawLines.push(trimmed);
  };

  for (const line of lines) {
    const secMatch =
      SECTION_HEADING_MD_RE.exec(line) ??
      SECTION_HEADING_PREFIX_RE.exec(line) ??
      SECTION_HEADING_CAPS_RE.exec(line);
    if (secMatch) {
      currentSection = Number(secMatch[1]);
      currentBlock = null;
      continue;
    }

    const combMatch = COMBINED_SEC_SUB_RE.exec(line);
    if (combMatch) {
      currentSection = Number(combMatch[1]);
      const block = ensureBlock(currentSection, [combMatch[2].toLowerCase()]);
      applyTrailingText(block, combMatch[3] ?? '');
      continue;
    }

    const rangeMatch = SUB_RANGE_RE.exec(line);
    if (rangeMatch) {
      const block = ensureBlock(currentSection, expandSubRange(rangeMatch[1], rangeMatch[2]));
      applyTrailingText(block, rangeMatch[3] ?? '');
      continue;
    }

    const singleSub = matchSingleSubHeader(line);
    if (singleSub) {
      const block = ensureBlock(currentSection, [singleSub.letter]);
      applyTrailingText(block, singleSub.trailing);
      continue;
    }

    if (ANSWERS_VARY_RE.test(line)) {
      const target = currentBlock ?? ensureBlock(currentSection, []);
      target.isAnswersWillVary = true;
      continue;
    }

    const possMatch = POSSIBLE_ANSWERS_RE.exec(line);
    if (possMatch) {
      const target = currentBlock ?? ensureBlock(currentSection, []);
      target.isPossibleAnswers = true;
      if (possMatch[1]?.trim()) {
        target.rawLines.push(possMatch[1].trim());
      }
      continue;
    }

    const target = currentBlock ?? ensureBlock(currentSection, []);
    target.rawLines.push(line);
  }

  return blocks;
}

const LINE_NUMBERED_START_RE = /^(?:câu\s*|q\s*)?(\d{1,2})(?:(?:\s*([.):\-])\s*)|\s+)(.+)$/i;

function splitInlineSequentially(
  startNum: number,
  initialBody: string,
  hasPunct: boolean,
  futureLineStarts: ReadonlySet<number>
): ParsedNumberedItem[] {
  const out: ParsedNumberedItem[] = [];
  let curNum = startNum;
  let rem = initialBody.trimStart();

  while (true) {
    const nextNum = curNum + 1;
    if (nextNum > 99 || futureLineStarts.has(nextNum)) {
      out.push({ num: curNum, text: rem.trim() });
      break;
    }

    // Require at least 1 character of current item before the next item number delimiter
    const pattern = hasPunct
      ? new RegExp(`(?:\\s+|[,;]\\s*)(${nextNum})\\s*[.):\\-]\\s*(?=\\S)`)
      : new RegExp(`\\s+(${nextNum})\\s+(?=\\S)`);

    const searchFrom = 1;
    if (rem.length <= searchFrom) {
      out.push({ num: curNum, text: rem.trim() });
      break;
    }

    const sub = rem.slice(searchFrom);
    const match = pattern.exec(sub);
    if (!match || match.index === undefined) {
      out.push({ num: curNum, text: rem.trim() });
      break;
    }

    const splitAt = searchFrom + match.index;
    const currentText = rem.slice(0, splitAt).trim();
    const nextRem = rem.slice(splitAt + match[0].length).trimStart();
    if (!currentText || !nextRem) {
      out.push({ num: curNum, text: rem.trim() });
      break;
    }

    out.push({ num: curNum, text: currentText });
    curNum = nextNum;
    rem = nextRem;
  }

  return out;
}

function extractNumberedItemsFromLines(rawLines: readonly string[]): ParsedNumberedItem[] {
  const preScanned = rawLines.map((line) => {
    const m = LINE_NUMBERED_START_RE.exec(line);
    if (!m) return { line, startNum: null as number | null, hasPunct: false, body: line };
    return {
      line,
      startNum: Number(m[1]),
      hasPunct: Boolean(m[2]),
      body: m[3],
    };
  });

  const items: ParsedNumberedItem[] = [];
  let expected = 1;

  for (let i = 0; i < preScanned.length; i += 1) {
    const row = preScanned[i];
    const futureStarts = new Set<number>();
    for (let j = i + 1; j < preScanned.length; j += 1) {
      const n = preScanned[j].startNum;
      if (n !== null) futureStarts.add(n);
    }

    const lastNum = items.length > 0 ? items[items.length - 1].num : 0;
    const isValidStart =
      row.startNum !== null &&
      row.startNum >= 1 &&
      (row.startNum === expected ||
        (items.length === 0 && row.startNum >= 1) ||
        (row.hasPunct && row.startNum > lastNum && row.startNum <= lastNum + 3));

    if (isValidStart && row.startNum !== null) {
      const splitItems = splitInlineSequentially(row.startNum, row.body, row.hasPunct, futureStarts);
      for (const item of splitItems) {
        items.push(item);
        expected = item.num + 1;
      }
    } else if (items.length > 0) {
      items[items.length - 1].text = `${items[items.length - 1].text}\n${row.line}`;
    } else {
      items.push({ num: expected, text: row.line });
      expected += 1;
    }
  }

  return items;
}

export interface BulkAnswerKeyParseOptions {
  instructions?: string;
  layout?: InlineAnswerLayout | null;
}

export interface BulkAnswerKeyParseResult {
  entries: VideoWorksheetAnswerKeyMap;
  matchedCount: number;
  mcqCount: number;
  openWithRefCount: number;
  openVaryCount: number;
  alignedBySections: boolean;
  warnings: string[];
}

function finalizeParseResult(
  entries: VideoWorksheetAnswerKeyMap,
  openVaryCount: number,
  alignedBySections: boolean,
  warnings: string[]
): BulkAnswerKeyParseResult {
  let mcqCount = 0;
  let openWithRefCount = 0;
  for (const entry of Object.values(entries)) {
    if (entry.kind === 'mcq') mcqCount += 1;
    else if (entry.correct_answer.trim()) openWithRefCount += 1;
  }
  return {
    entries,
    matchedCount: mcqCount + openWithRefCount,
    mcqCount,
    openWithRefCount,
    openVaryCount,
    alignedBySections,
    warnings,
  };
}

/**
 * Parses bulk teacher input — supporting both simple numbered/inline lists (`1. A  2. B`)
 * and full Teacher's Book multi-section answer keys (`# 1 BEFORE YOU WATCH`, `a-b Answers will vary.`,
 * `c 1 give 2 do...`, `Possible answers:`, numeric alternatives like `1/one`, `40,000`).
 */
export function parseBulkVideoAnswerKeysDetailed(
  rawText: string,
  questionCount: number,
  options?: BulkAnswerKeyParseOptions
): BulkAnswerKeyParseResult {
  const result: VideoWorksheetAnswerKeyMap = {};
  if (!rawText.trim() || questionCount <= 0) {
    return finalizeParseResult(result, 0, false, []);
  }

  const lines = rawText
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (isStructuredTeacherBookInput(lines)) {
    const sections = parseAnswerSections(lines);
    const warnings: string[] = [];

    let resolvedLayout = options?.layout ?? null;
    if (!resolvedLayout && options?.instructions) {
      const authored = buildWorksheetAuthorLayout(options.instructions);
      if (authored.kind === 'inline') {
        resolvedLayout = authored.layout;
      }
    }

    const slotSections =
      options?.instructions && resolvedLayout
        ? extractWorksheetSlotSections(options.instructions, resolvedLayout)
        : null;

    if (slotSections?.hasStructure) {
      let openVaryCount = 0;
      let lastResolvedSec: number | null = null;

      for (const block of sections) {
        const items = extractNumberedItemsFromLines(block.rawLines);
        const sec = block.sectionNumber ?? lastResolvedSec;
        let targetSlots: number[] = [];

        if (block.subLetters.length > 0) {
          if (sec !== null) {
            for (const sub of block.subLetters) {
              const found = slotSections.bySectionSub.get(`${sec}:${sub}`);
              if (found?.length) targetSlots.push(...found);
            }
          }
          // Fallback: unique sub-letter lookup when top-level section number is absent
          if (targetSlots.length === 0 && block.sectionNumber === null) {
            for (const sub of block.subLetters) {
              const matches = Array.from(slotSections.bySectionSub.entries()).filter(([k]) =>
                k.endsWith(`:${sub}`)
              );
              if (matches.length === 1) {
                targetSlots.push(...matches[0][1]);
              }
            }
          }
        } else if (sec !== null) {
          targetSlots = [...(slotSections.bySection.get(sec) ?? [])];
        }

        if (!targetSlots.length) {
          const secLabel = `${block.sectionNumber ?? ''}${block.subLetters.join('-')}` || 'không rõ mục';
          if (items.length > 0 || block.isAnswersWillVary) {
            warnings.push(`Không tìm thấy ô câu hỏi khớp với mục "${secLabel}" trong bài tập.`);
          }
          continue;
        }

        if (block.sectionNumber !== null) lastResolvedSec = block.sectionNumber;

        if (block.isAnswersWillVary && items.length === 0) {
          for (const slotIdx of targetSlots) {
            if (slotIdx < 0 || slotIdx >= questionCount) continue;
            result[String(slotIdx)] = { kind: 'open', correct_answer: '' };
            openVaryCount += 1;
          }
          continue;
        }

        if (items.length === 0) continue;

        if (items.length > 1 && targetSlots.length === 1) {
          const combined = items.map((it) => `${it.num}. ${it.text}`).join('\n');
          const targetIdx = targetSlots[0];
          if (targetIdx >= 0 && targetIdx < questionCount) {
            result[String(targetIdx)] = { kind: 'open', correct_answer: combined };
          }
          continue;
        }

        // Check whether all item numbers fit 1..targetSlots.length unambiguously
        const uniqueNums = new Set(items.map((it) => it.num));
        const useNumberIndex =
          uniqueNums.size === items.length &&
          items.every((it) => it.num >= 1 && it.num <= targetSlots.length);

        let overflowed = 0;
        items.forEach((item, posIdx) => {
          const slotPos = useNumberIndex ? item.num - 1 : posIdx;
          if (slotPos < 0 || slotPos >= targetSlots.length) {
            overflowed += 1;
            return;
          }
          const targetIdx = targetSlots[slotPos];
          if (targetIdx < 0 || targetIdx >= questionCount) return;
          const { kind: explicitKind, text } = parseExplicitTag(item.text);
          const forcedKind = explicitKind ?? (block.isPossibleAnswers ? 'open' : undefined);
          if (!text && forcedKind === 'mcq') return;
          const entry = normalizeParsedEntry(text, forcedKind);
          const slotPrompt = resolvedLayout
            ? Array.from(resolvedLayout.slots.values())
                .flat()
                .find((s) => s.index === targetIdx)?.label
            : undefined;
          if (entry.kind === 'mcq' && slotPrompt) {
            const derived = derivePromptEquivalentVariants(slotPrompt, entry.correct_answer);
            if (derived.length > 0) {
              entry.accepted_variants = derived;
            }
          }
          entry.grading_tier = classifyVideoQuestionGradingTier({
            kind: entry.kind,
            correctAnswer: entry.correct_answer,
            questionPrompt: slotPrompt,
            acceptedVariants: entry.accepted_variants,
          });
          result[String(targetIdx)] = entry;
        });

        if (overflowed > 0) {
          const secLabel = `${block.sectionNumber ?? ''}${block.subLetters.join('-')}` || 'mục';
          warnings.push(`Mục "${secLabel}" có ${overflowed} đáp án dư so với số ô câu hỏi (${targetSlots.length}).`);
        }
      }

      return finalizeParseResult(result, openVaryCount, true, warnings);
    }

    // Fallback: flatten parsed Teacher's Book items sequentially instead of resetting globally to index 0
    warnings.push('Không đọc được cấu trúc mục của đề bài nên đã ghép tuần tự từ Câu 1.');
    let cursor = 0;
    for (const block of sections) {
      const items = extractNumberedItemsFromLines(block.rawLines);
      if (block.isAnswersWillVary && items.length === 0) continue;
      for (const item of items) {
        if (cursor >= questionCount) {
          warnings.push('Số lượng đáp án vượt quá số câu hỏi hiện có của bài.');
          break;
        }
        const { kind: explicitKind, text } = parseExplicitTag(item.text);
        const forcedKind = explicitKind ?? (block.isPossibleAnswers ? 'open' : undefined);
        if (!text && forcedKind === 'mcq') continue;
        result[String(cursor)] = normalizeParsedEntry(text, forcedKind);
        cursor += 1;
      }
      if (cursor >= questionCount) break;
    }

    return finalizeParseResult(result, 0, false, warnings);
  }

  // Flat format: 1) Check inline multi-pair line format (e.g. "1. A  2. B  3. C")
  const inlineMatches = Array.from(
    rawText.matchAll(/(?:^|\s)(\d{1,2})\s*[.):\-]\s*([A-Fa-f]|True|False|T|F|Yes|No|NG|Not\s+Given)(?=\s|$|[,;])/gi)
  );
  const inlineLineMatchCount = lines.length === 1 ? inlineMatches.length : 0;
  if (inlineLineMatchCount >= 2) {
    for (const m of inlineMatches) {
      const idx = Number(m[1]) - 1;
      if (!Number.isInteger(idx) || idx < 0 || idx >= questionCount) continue;
      const val = m[2].trim();
      result[String(idx)] = classifyParsedKeyToken(
        val.length === 1 ? val.toUpperCase() : val,
        'mcq'
      );
    }
    return finalizeParseResult(result, 0, false, []);
  }

  // Bare inline single-line without punctuation (e.g. "1 give 2 do 3 go on")
  if (lines.length === 1 && /^\d{1,2}\s+\S/.test(lines[0])) {
    const bareItems = extractNumberedItemsFromLines(lines);
    if (bareItems.length >= 2) {
      for (const item of bareItems) {
        const idx = item.num - 1;
        if (idx < 0 || idx >= questionCount) continue;
        const { kind, text } = parseExplicitTag(item.text);
        if (!text && kind === 'mcq') continue;
        result[String(idx)] = normalizeParsedEntry(text, kind);
      }
      return finalizeParseResult(result, 0, false, []);
    }
  }

  let parsedNumbered = false;
  for (const line of lines) {
    const numbered = /^(?:câu\s*|q\s*)?(\d{1,2})\s*[.):\-]\s*(.+)$/i.exec(line);
    if (!numbered) continue;
    parsedNumbered = true;
    const idx = Number(numbered[1]) - 1;
    if (!Number.isInteger(idx) || idx < 0 || idx >= questionCount) continue;
    const { kind, text } = parseExplicitTag(numbered[2]);
    if (!text && kind === 'mcq') continue;
    result[String(idx)] = normalizeParsedEntry(text, kind);
  }

  if (parsedNumbered) return finalizeParseResult(result, 0, false, []);

  // Sequential lines mapped 0..min(lines.length, questionCount)-1
  lines.slice(0, questionCount).forEach((line, idx) => {
    const { kind, text } = parseExplicitTag(line);
    if (!text && kind === 'mcq') return;
    result[String(idx)] = normalizeParsedEntry(text, kind);
  });

  return finalizeParseResult(result, 0, false, []);
}

/**
 * Backward-compatible wrapper returning the mapped `VideoWorksheetAnswerKeyMap`.
 */
export function parseBulkVideoAnswerKeys(
  rawText: string,
  questionCount: number,
  options?: BulkAnswerKeyParseOptions
): VideoWorksheetAnswerKeyMap {
  return parseBulkVideoAnswerKeysDetailed(rawText, questionCount, options).entries;
}

export function countAnswerKeyStats(
  keys: VideoWorksheetAnswerKeyMap,
  hiddenIndexes?: readonly number[]
): {
  total: number;
  mcqCount: number;
  openCount: number;
  hiddenCount: number;
} {
  const hiddenSet = new Set(hiddenIndexes ?? []);
  let mcqCount = 0;
  let openCount = 0;
  let hiddenCount = 0;
  for (const [keyStr, entry] of Object.entries(keys)) {
    const idx = Number(keyStr);
    if (Number.isInteger(idx) && hiddenSet.has(idx)) {
      hiddenCount += 1;
      continue;
    }
    if (entry.kind === 'mcq') mcqCount += 1;
    else openCount += 1;
  }
  return { total: mcqCount + openCount, mcqCount, openCount, hiddenCount };
}

export type VideoQuestionTriageBucket =
  | 'matched_exact'
  | 'matched_variant'
  | 'needs_video_check'
  | 'needs_language_review';

export interface ComputedQuestionGrade {
  index: number;
  hidden: boolean;
  kind: VideoWorksheetQuestionKind;
  gradingTier: VideoWorksheetGradingTier;
  correctAnswer: string;
  acceptedVariants: string[];
  status: VideoWorksheetGradeStatus;
  suggestedStatus: VideoWorksheetGradeStatus;
  matchType: 'exact' | 'variant' | 'near' | 'none';
  matchedVariant?: string;
  triageBucket: VideoQuestionTriageBucket;
  source: 'auto' | 'teacher';
  note?: string;
  correctedAnswer?: string;
  videoTimestamp?: number;
}

export interface SubmissionGradingSummary {
  items: ComputedQuestionGrade[];
  visibleCount: number;
  hiddenCount: number;
  mcqTotal: number;
  mcqCorrect: number;
  mcqIncorrect: number;
  openTotal: number;
  openGraded: number;
  openPending: number;
  batchConfirmableIndexes: number[];
  triageCounts: {
    matchedExact: number;
    matchedVariant: number;
    needsVideoCheck: number;
    needsLanguageReview: number;
  };
  canConfirm: boolean;
  confirmedAt: string | null;
}

/**
 * Computes effective per-question grading summary for a video worksheet submission:
 * - Visible MCQ questions with a key are auto-graded immediately (including derived collocation
 *   variants and explicit accepted_variants), unless overridden by teacher.
 * - Open-ended questions are NEVER auto-graded even when a reference answer exists;
 *   they stay 'pending' until explicitly confirmed by a teacher (with 1-click batch confirm
 *   available for high-confidence exact/variant matches!).
 */
export function computeSubmissionGradingSummary(params: {
  questionCount: number;
  answers: readonly string[];
  hiddenIndexes?: readonly number[];
  questions?: readonly string[];
  imageSlotIndexes?: ReadonlySet<number>;
  answerKeys: VideoWorksheetAnswerKeyMap;
  savedGrades?: VideoWorksheetGradeMap;
  confirmedAt?: string | null;
}): SubmissionGradingSummary {
  const hiddenSet = new Set(params.hiddenIndexes ?? []);
  const items: ComputedQuestionGrade[] = [];
  const batchConfirmableIndexes: number[] = [];
  let visibleCount = 0;
  let hiddenCount = 0;
  let mcqTotal = 0;
  let mcqCorrect = 0;
  let mcqIncorrect = 0;
  let openTotal = 0;
  let openGraded = 0;
  let openPending = 0;
  const triageCounts = {
    matchedExact: 0,
    matchedVariant: 0,
    needsVideoCheck: 0,
    needsLanguageReview: 0,
  };

  for (let i = 0; i < params.questionCount; i++) {
    const keyStr = String(i);
    const hidden = hiddenSet.has(i);
    const keyEntry = params.answerKeys[keyStr];
    const saved = params.savedGrades?.[keyStr];
    const prompt = params.questions?.[i];
    const isImageSlot = Boolean(params.imageSlotIndexes?.has(i));
    const kind: VideoWorksheetQuestionKind =
      keyEntry?.kind === 'mcq' && keyEntry.correct_answer.trim() ? 'mcq' : 'open';
    const correctAnswer = keyEntry?.correct_answer?.trim() ?? '';
    const acceptedVariants = keyEntry?.accepted_variants ?? [];
    const gradingTier = classifyVideoQuestionGradingTier({
      kind,
      correctAnswer,
      questionPrompt: prompt,
      acceptedVariants,
      explicitTier: keyEntry?.grading_tier,
      isImageSlot,
    });
    const note = saved?.note?.trim() || undefined;
    const correctedAnswer = saved?.corrected_answer?.trim() || undefined;
    const videoTimestamp =
      typeof saved?.video_timestamp === 'number' && Number.isFinite(saved.video_timestamp)
        ? Math.floor(saved.video_timestamp)
        : undefined;

    if (hidden) {
      hiddenCount += 1;
      items.push({
        index: i,
        hidden: true,
        kind,
        gradingTier,
        correctAnswer,
        acceptedVariants,
        status: 'pending',
        suggestedStatus: 'pending',
        matchType: 'none',
        triageBucket: 'needs_language_review',
        source: 'teacher',
        note,
        correctedAnswer,
        videoTimestamp,
      });
      continue;
    }

    visibleCount += 1;
    const matchRes = correctAnswer
      ? matchVideoObjectiveAnswer(params.answers[i], correctAnswer, {
          questionPrompt: prompt,
          acceptedVariants,
        })
      : { matched: false, matchType: 'none' as const };

    if (kind === 'mcq') {
      mcqTotal += 1;
      const teacherOverride =
        saved && saved.source === 'teacher' && saved.status !== 'pending';
      const suggestedStatus: VideoWorksheetGradeStatus = matchRes.matched ? 'correct' : matchRes.matchType === 'near' ? 'partial' : 'incorrect';
      const status: VideoWorksheetGradeStatus = teacherOverride
        ? saved.status
        : matchRes.matched
          ? 'correct'
          : 'incorrect';
      const source: 'auto' | 'teacher' = teacherOverride ? 'teacher' : 'auto';
      if (status === 'correct') mcqCorrect += 1;
      else if (status === 'incorrect') mcqIncorrect += 1;

      const triageBucket: VideoQuestionTriageBucket =
        matchRes.matchType === 'exact'
          ? 'matched_exact'
          : matchRes.matchType === 'variant'
            ? 'matched_variant'
            : 'needs_video_check';
      if (triageBucket === 'matched_exact') triageCounts.matchedExact += 1;
      else if (triageBucket === 'matched_variant') triageCounts.matchedVariant += 1;
      else triageCounts.needsVideoCheck += 1;

      items.push({
        index: i,
        hidden: false,
        kind: 'mcq',
        gradingTier,
        correctAnswer,
        acceptedVariants,
        status,
        suggestedStatus,
        matchType: matchRes.matchType,
        matchedVariant: matchRes.matchedVariant,
        triageBucket,
        source,
        note,
        correctedAnswer,
        videoTimestamp,
      });
    } else {
      openTotal += 1;
      const isTeacherGraded =
        Boolean(saved) &&
        saved?.source === 'teacher' &&
        (saved.status === 'correct' || saved.status === 'partial' || saved.status === 'incorrect');
      const status: VideoWorksheetGradeStatus = isTeacherGraded ? saved!.status : 'pending';
      if (isTeacherGraded) openGraded += 1;
      else openPending += 1;

      const isShortRef = gradingTier === 'exact' || gradingTier === 'variant';
      const suggestedStatus: VideoWorksheetGradeStatus = matchRes.matched && isShortRef
        ? 'correct'
        : matchRes.matchType === 'near'
          ? 'partial'
          : 'pending';

      let triageBucket: VideoQuestionTriageBucket;
      if (matchRes.matched && isShortRef) {
        triageBucket = matchRes.matchType === 'exact' ? 'matched_exact' : 'matched_variant';
        if (!isTeacherGraded) {
          batchConfirmableIndexes.push(i);
        }
      } else if (gradingTier === 'creative') {
        triageBucket = 'needs_language_review';
      } else {
        triageBucket = 'needs_video_check';
      }

      if (triageBucket === 'matched_exact') triageCounts.matchedExact += 1;
      else if (triageBucket === 'matched_variant') triageCounts.matchedVariant += 1;
      else if (triageBucket === 'needs_video_check') triageCounts.needsVideoCheck += 1;
      else triageCounts.needsLanguageReview += 1;

      items.push({
        index: i,
        hidden: false,
        kind: 'open',
        gradingTier,
        correctAnswer,
        acceptedVariants,
        status,
        suggestedStatus,
        matchType: matchRes.matchType,
        matchedVariant: matchRes.matchedVariant,
        triageBucket,
        source: 'teacher',
        note,
        correctedAnswer,
        videoTimestamp,
      });
    }
  }

  return {
    items,
    visibleCount,
    hiddenCount,
    mcqTotal,
    mcqCorrect,
    mcqIncorrect,
    openTotal,
    openGraded,
    openPending,
    batchConfirmableIndexes,
    triageCounts,
    canConfirm: openPending === 0 && (mcqTotal + openTotal) > 0,
    confirmedAt: params.confirmedAt ?? null,
  };
}

/** Builds a server-validatable `VideoWorksheetGradeMap` preserving strict auto vs teacher provenance. */
export function buildPersistableGradeMap(summary: SubmissionGradingSummary): VideoWorksheetGradeMap {
  const out: VideoWorksheetGradeMap = {};
  for (const item of summary.items) {
    if (item.hidden) continue;
    const entry: VideoWorksheetQuestionGrade = {
      status: item.status,
      source: item.kind === 'mcq' ? item.source : 'teacher',
    };
    if (item.note) entry.note = item.note;
    if (item.correctedAnswer) entry.corrected_answer = item.correctedAnswer;
    if (item.videoTimestamp !== undefined) entry.video_timestamp = item.videoTimestamp;
    out[String(item.index)] = entry;
  }
  return out;
}
