import {
  FillWordBankPayload,
  InlineChoicePayload,
  MatchingPayload,
  MultipleChoiceItem,
  MultipleChoiceOption,
  MultipleChoicePayload,
  MultiSelectPayload,
  OrderingPayload,
  ReadingActivityPayload,
  ReadingActivityType,
  ReadingAnswerKey,
  ReadingGradingMode,
  MinerUSectionRole,
  ReadingSectionCategory,
  ShortAnswerPayload,
  TextHighlightPayload,
  TrueFalsePayload,
  WritingProjectPayload,
} from '../types/reading';
import {
  cleanOcrMarkdown,
  detectInputFormat,
  safeParseLooseJson,
} from './bulkInputNormalizer';
import { normalizeClozePassageTokens, tokenizeHighlightPassage } from './readingEngine';
import { extractAnswerValueForFillWordBankItem, parseFalseRewrite, resolveInlineChoiceFromInput } from './readingBulkAnswerKeyParser';
import {
  extractMatchingPairsFromLines,
  normalizeMatchingToken,
  resolveLeftItemId,
  resolveRightItemId,
} from './matchingBoardHelper';
import {
  buildReadingWordSearchPayload,
  extractWordSearchTargetWords,
  isWordSearchActivityBlock,
  type WordSearchWordInput,
} from './readingWordSearchHelper';

export interface ParsedReadingActivityDraft {
  tempId: string;
  sort_order: number;
  title: string;
  instruction: string;
  activity_type: ReadingActivityType;
  grading_mode: ReadingGradingMode;
  payload: ReadingActivityPayload;
  answer_key: ReadingAnswerKey;
  item_explanations?: Record<string, string>;
  confidence: number;
  warnings: string[];
  rawBlock: string;
  /** Only the parser's plain numbered-list fallback may be refined by a separate key. */
  untypedList?: boolean;
}

export type SectionPedagogicalIntent =
  | 'metadata_skip'
  | 'read_only_reference'
  | 'story_chapter'
  | 'exercise_block';

export interface ParsedReadingSectionDraft {
  tempId: string;
  category: ReadingSectionCategory;
  title: string;
  sort_order: number;
  is_unlocked: boolean;
  content_markdown?: string | null;
  word_count?: number | null;
  sectionRole?: MinerUSectionRole;
  sectionIntent?: SectionPedagogicalIntent;
  hasExercises?: boolean;
  excludedFromImport?: boolean;
  reorderedNote?: string;
  originalContentMarkdown?: string | null;
  aiSourceMarkdown?: string | null;
  activities: ParsedReadingActivityDraft[];
}

export interface ParsedReadingBookDraft {
  title: string;
  level: string;
  description: string;
  cover_url?: string | null;
  sections: ParsedReadingSectionDraft[];
  globalWarnings: string[];
}

let tempCounter = 0;
function nextTempId(prefix: string): string {
  tempCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${tempCounter}`;
}

const NUMBER_WORD_MAP: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
};

const ACTIVITY_START_VERB_RE =
  /^(?:\*{0,2}(?:RESEARCH|DECODE|THINK\s+CRITICALLY|COMMUNICATE|CREATE|PROJECT|WRITING|SPEAKING|DISCUSS|WORD\s*SQUARE|WORD\s*SEARCH|VOCABULARY|MATCHING|COMPREHENSION(?:\s+CHECK)?)\*{0,2}\b[:.\-\s]*|(?:Read|Imagine|Research|Complete|Replace|Match|Look\s+at|Think|Discuss|Communicate|Answer|Create|Write|Check|Put|Choose|Decode|Find|Tick|Circle|Underline|Listen|Work|Rank|Order|Use|Now\s+answer|Now\s+circle|Select)\b)/i;

const CONTAINER_HEADING_RE =
  /^(?:\d+[.):]?\s*)?(?:activities|chapter\s*\d*\s*check|after[\s-]+reading|before[\s-]+reading|while[\s-]+reading|exercises?|comprehension(?:\s+check)?|reading\s+comprehension)$/i;

const KNOWN_MULTI_WORD_BANK_PHRASES = [
  'bunk bed',
  'in winter',
  'in summer',
  'three weeks',
  'two weeks',
  'one week',
  'new york',
  'ellis island',
  'first class',
  'second class',
  'third class',
  'look after',
  'find out',
  'give up',
  'turn on',
  'turn off',
  'get on',
  'get off',
];

function stripMarkdownFormatting(s: string): string {
  return s
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .trim();
}

function classifySectionCategory(
  title: string,
  fallback?: ReadingSectionCategory
): ReadingSectionCategory {
  const lower = title.toLowerCase();
  if (/think\s+ahead|before.*read|pre[\s-]*reading|warm[\s-]*up/.test(lower)) {
    return 'pre_reading';
  }
  if (/chapter\s*\d+|unit\s*\d+|part\s*\d+|chapter\s+check|story\s+check|comprehension/.test(lower)) {
    return 'chapter_check';
  }
  if (/vocabulary|words|glossary/.test(lower)) {
    return 'vocabulary';
  }
  if (/language|grammar|decode|structures/.test(lower)) {
    return 'language';
  }
  if (/discussion|speak|talk|debate|critical/.test(lower)) {
    return 'discussion';
  }
  if (/project|create|profile|writing|research\s+task/.test(lower)) {
    return 'project';
  }
  return fallback ?? 'chapter_check';
}

function normalizeSectionTitle(rawHeading: string): {
  title: string;
  inlineInstruction: string;
} {
  const clean = stripMarkdownFormatting(rawHeading.replace(/^#+\s*/, '').trim());

  // Pattern: "CHAPTER 1 Are the sentences true or false?"
  const chapMatch = clean.match(/^(chapter|unit|part)\s+(\d+)\s*[:.\-–]?\s*(.*)$/i);
  if (chapMatch) {
    const label = chapMatch[1][0].toUpperCase() + chapMatch[1].slice(1).toLowerCase();
    const num = chapMatch[2];
    const rest = chapMatch[3].trim();
    return {
      title: `${label} ${num}`,
      inlineInstruction: rest,
    };
  }

  // Pattern: "Think Ahead: ..." or "Focus on Vocabulary"
  const namedMatch = clean.match(
    /^(Think\s+Ahead|Before\s+You\s+Read|After\s+Reading|Focus\s+on\s+Vocabulary|Vocabulary|Focus\s+on\s+Language|Language\s+Focus|Grammar|Discussion|Project)(?:\s*[:.\-–]\s*(.+))?$/i
  );
  if (namedMatch) {
    return {
      title: namedMatch[1].trim(),
      inlineInstruction: (namedMatch[2] ?? '').trim(),
    };
  }

  return { title: clean, inlineInstruction: '' };
}

function isSectionHeaderLine(line: string): {
  isHeader: boolean;
  level: number;
  rawText: string;
} {
  const trimmed = line.trim();
  if (!trimmed) return { isHeader: false, level: 0, rawText: '' };

  const md = trimmed.match(/^(#{1,3})\s+(.+)$/);
  if (md) {
    return { isHeader: true, level: md[1].length, rawText: md[2].trim() };
  }

  const plain = stripMarkdownFormatting(trimmed);
  if (/^(?:CHAPTER|UNIT|PART)\s+\d+(?:\b|\s|$)/i.test(plain)) {
    return { isHeader: true, level: 2, rawText: plain };
  }
  if (
    /^(?:ACTIVITIES|Think Ahead|Before You Read|After Reading|Chapter Check|Focus on Vocabulary|Focus on Language|Language Focus|Discussion|Project)$/i.test(
      plain
    )
  ) {
    return { isHeader: true, level: 2, rawText: plain };
  }

  return { isHeader: false, level: 0, rawText: '' };
}

/**
 * Trích xuất đáp án tự gõ ở cuối khối dạng Answer: / Answers: / Key: / Đáp án:
 */
const ANSWER_HEADER = /^(?:answers?|answer\s+key|key|(?:correct\s+)?order|đáp án)\s*:\s*/iu;

function extractExplicitAnswerBlock(lines: string[]): {
  bodyLines: string[];
  answerLines: string[];
} {
  const idx = lines.findIndex(l => ANSWER_HEADER.test(l.trim()));
  if (idx === -1) return { bodyLines: lines, answerLines: [] };
  return {
    bodyLines: lines.slice(0, idx),
    answerLines: lines.slice(idx),
  };
}

function parseExplicitAnswers(answerLines: string[]) {
  const raw = answerLines.join('\n').trim().replace(ANSWER_HEADER, '');
  const map: Record<string, string> = {};
  const list: string[] = [];
  const ambiguous = new Set<string>();
  // Preserve line boundaries and commas inside a written answer.
  for (const part of raw.split(/\n|[,;|](?=\s*(?:(?:\d+|[a-z])\s*[.):=\-]|\d+\s+\S))/iu)) {
    const pair = part.trim().match(/^(\d+|[a-z])\s*[.):=\-]\s*(.+)$|^(\d+)\s+(.+)$/iu);
    if (pair) {
      const id = (pair[1] ?? pair[3]).toLowerCase();
      if (Object.hasOwn(map, id)) ambiguous.add(id);
      map[id] = (pair[2] ?? pair[4]).trim();
    } else if (part.trim()) {
      const tokens = part.trim().split(/\s*[,;|→]\s*/u).filter(Boolean);
      if (tokens.length === 1 && /^(?:[a-zđ]|true|false|đúng|sai)(?:\s+(?:[a-zđ]|true|false|đúng|sai))+$/iu.test(tokens[0])) {
        list.push(...tokens[0].split(/\s+/u));
      } else list.push(...tokens);
    }
  }
  if (!Object.keys(map).length) list.forEach((value, index) => { map[String(index + 1)] = value; });
  for (const id of ambiguous) delete map[id];
  return { map, list };
}

const TRUE_FALSE_HINT_RE =
  /\b(?:true\s*(?:\/|or|and|&)\s*false|t\s*\/\s*f)\b|đúng\s*(?:\/|hay|hoặc)\s*sai|(?:^|[\s(])(?:đ|d)\s*\/\s*s(?:$|[\s).,:])/iu;

const INLINE_TF_MARKER_RE =
  /\s*(?:\((T|F|True|False|Đúng|Sai|Đ|S)\)|\[(T|F|True|False|Đúng|Sai|Đ|S)\])\s*$/iu;

function parseTfToken(raw: string): boolean | null {
  const norm = raw.trim().toLowerCase();
  if (norm === 't' || norm === 'true' || norm === 'đúng' || norm === 'dung' || norm === 'đ') {
    return true;
  }
  if (norm === 'f' || norm === 'false' || norm === 'sai' || norm === 's') {
    return false;
  }
  return null;
}

// A labelled rewrite is part of the task. A parenthetical explanation alone
// is ordinary feedback and must not create a new submission requirement.
function truthAnswer(raw: string) {
  const rewrite = parseFalseRewrite(raw);
  if (rewrite) return { value: false, explanation: rewrite, correction: true };
  const note = raw.trim().match(/^(\S+?)\.?\s*\((.+)\)$/u);
  const value = parseTfToken(note?.[1] ?? raw.replace(/\.$/u, ''));
  return value === null ? null : { value, explanation: note?.[2], correction: false };
}

const EXPLICIT_TYPE_LINE_RE = /^\[\s*(?:type|dạng|dang|format)\s*:\s*([a-zA-Z0-9_/\-\s\u00C0-\u024F]+?)\s*\]$/i;

const EXPLICIT_TYPE_ALIAS_MAP: Record<string, ReadingActivityType> = {
  true_false: 'true_false',
  true_false_correction: 'true_false',
  'true/false': 'true_false',
  'true-false': 'true_false',
  tf: 'true_false',
  t_f: 'true_false',
  't/f': 'true_false',
  dung_sai: 'true_false',
  'đúng/sai': 'true_false',
  'đ/s': 'true_false',
  multiple_choice: 'multiple_choice',
  mcq: 'multiple_choice',
  mc: 'multiple_choice',
  choice: 'multiple_choice',
  trac_nghiem: 'multiple_choice',
  fill_word_bank: 'fill_word_bank',
  fill_blank: 'fill_word_bank',
  fill_in_the_blank: 'fill_word_bank',
  fill: 'fill_word_bank',
  cloze: 'fill_word_bank',
  word_bank: 'fill_word_bank',
  dien_tu: 'fill_word_bank',
  matching: 'matching',
  match: 'matching',
  noi_cap: 'matching',
  ordering: 'ordering',
  order: 'ordering',
  sap_xep: 'ordering',
  multi_select: 'multi_select',
  multiselect: 'multi_select',
  checkbox: 'multi_select',
  chon_nhieu: 'multi_select',
  inline_choice: 'inline_choice',
  inline: 'inline_choice',
  underline: 'inline_choice',
  text_highlight: 'text_highlight',
  word_search: 'text_highlight',
  highlight: 'text_highlight',
  short_answer: 'short_answer',
  open: 'short_answer',
  qa: 'short_answer',
  tu_luan: 'short_answer',
  writing_project: 'writing_project',
  writing: 'writing_project',
  essay: 'writing_project',
};

function resolveExplicitTypeDirective(lines: readonly string[]): {
  explicitType?: ReadingActivityType;
  correction?: boolean;
  cleanedLines: string[];
} {
  let explicitType: ReadingActivityType | undefined;
  let correction: boolean | undefined;
  const cleanedLines: string[] = [];
  for (const line of lines) {
    const m = line.trim().match(EXPLICIT_TYPE_LINE_RE);
    if (m && !explicitType) {
      const key = m[1].trim().toLowerCase().replace(/\s+/g, '_');
      const resolved =
        EXPLICIT_TYPE_ALIAS_MAP[key] ??
        EXPLICIT_TYPE_ALIAS_MAP[m[1].trim().toLowerCase()];
      if (resolved) {
        explicitType = resolved;
        if (resolved === 'true_false') correction = key === 'true_false_correction';
        continue;
      }
    }
    cleanedLines.push(line);
  }
  return { explicitType, correction, cleanedLines };
}

/**
 * Tách 1 Section thành nhiều khối Activity con (VD: Exercise 1, 2, 3).
 */
interface RawActivityBlock {
  title: string;
  instruction: string;
  bodyLines: string[];
  rawBlock: string;
  explicitType?: ReadingActivityType;
  correction?: boolean;
}

function stripCheckboxAndBulletPrefix(raw: string): {
  text: string;
  hasCheckboxMarker: boolean;
  isChecked: boolean;
} {
  let s = raw.trim();
  let hasCheckboxMarker = false;
  let isChecked = false;

  // Strip Markdown table cell boundaries around single-row option strips: "| □ A ... | □ B ... |"
  if (s.startsWith('|') && s.endsWith('|')) {
    s = s.replace(/^\|+|\|+$/g, '').replace(/\s*\|\s*/g, '   ').trim();
  }

  const checkMatch = s.match(
    /^(?:[-•*]\s+)?(?:\[(x|✓|✔|\s)?\]|([□☐☑✅]))\s*(.*)$/iu
  );
  if (checkMatch) {
    hasCheckboxMarker = true;
    const inner = (checkMatch[1] ?? checkMatch[2] ?? '').trim();
    isChecked = /[x✓✔☑✅]/iu.test(inner);
    s = (checkMatch[3] ?? '').trim();
  } else if (/^\$\\square\$\s*/i.test(s)) {
    hasCheckboxMarker = true;
    s = s.replace(/^\$\\square\$\s*/i, '').trim();
  } else if (/^\*[A-Ea-e][.)\]]\s+/.test(s) && !s.endsWith('*')) {
    isChecked = true;
    s = s.slice(1).trim();
  } else if (/^[-•*]\s+\(?[A-Ea-e][.)\]]/.test(s)) {
    s = s.replace(/^[-•*]\s+/, '').trim();
  }

  return { text: s, hasCheckboxMarker, isChecked };
}

function splitInlineMcqSegments(rawLine: string): string[] {
  let line = rawLine.trim();
  if (!line) return [];
  if (line.startsWith('|') && line.endsWith('|')) {
    const cells = line
      .split('|')
      .map((c) => c.trim())
      .filter((c) => c && !/^[-:]+$/.test(c));
    if (cells.length >= 2) {
      return cells.flatMap((c) => splitInlineMcqSegments(c));
    }
  }

  // Split inline checkbox/spaced options like:
  // "1 Where did Robin live? A In London  B In Sherwood Forest  C In York"
  // or "□ A London □ B Sherwood □ C York"
  // or "A) London B) Sherwood C) York"
  const normalized = line.replace(/\$\\square\$/gi, '□');
  const markerRe =
    /(?:^|\s{2,}|\s+(?=(?:\[[x✓✔\s]?\]\s*|[□☐☑✅]\s*)\(?[A-E](?:[.):\]]|\s+))|\s+(?=\(?[A-E][.)\]]\s+)|\s+(?=[B-E]\s+[A-Z0-9"‘“]))(?=(?:\[[x✓✔\s]?\]\s*|[□☐☑✅]\s*)?(?:\*\*|__)?\(?([A-E])(?:\*\*|__)?(?:[.):\]]|\s+))/g;

  const indices: Array<{ index: number; letter: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = markerRe.exec(normalized)) !== null) {
    if (m.index === markerRe.lastIndex) {
      markerRe.lastIndex += 1;
    }
    const startAt = m.index + (m[0].length - m[0].trimStart().length);
    indices.push({ index: startAt, letter: m[1].toUpperCase() });
  }

  if (indices.length >= 2) {
    // Verify we have sequential A -> B (or starts before A with stem + A + B)
    const letters = indices.map((x) => x.letter);
    const hasAandB = letters.includes('A') && letters.includes('B');
    if (hasAandB) {
      const segments: string[] = [];
      if (indices[0].index > 0) {
        const prefix = normalized.slice(0, indices[0].index).trim();
        if (prefix) segments.push(prefix);
      }
      for (let k = 0; k < indices.length; k += 1) {
        const end = k + 1 < indices.length ? indices[k + 1].index : normalized.length;
        const seg = normalized.slice(indices[k].index, end).trim();
        if (seg) segments.push(seg);
      }
      return segments;
    }
  }

  return [normalized];
}

function parseExplicitOptionCandidate(rawLine: string): {
  id: string;
  text: string;
  isMarkedCorrect: boolean;
  explicitDelimiter: boolean;
} | null {
  const { text: stripped, hasCheckboxMarker, isChecked } = stripCheckboxAndBulletPrefix(rawLine);
  if (!stripped) return null;

  // Match: "A. text", "A) text", "(A) text", "[A] text", "**A** text", "**A.** text"
  const explicitM = stripped.match(
    /^(?:\*\*|__)?\(?([A-Ea-e])\)?(?:\*\*|__)?([.):\]])\s*(.+)$/
  );
  if (explicitM) {
    let optText = explicitM[3].trim();
    let correct = isChecked;
    const endCheck = optText.match(/\s*(?:\[(?:x|✓|✔)\]|\((?:✓|✔|correct|đúng)\))\s*$/i);
    if (endCheck) {
      correct = true;
      optText = optText.slice(0, endCheck.index).trim();
    }
    if (hasCheckboxMarker && /\s*\[(?:x|✓|✔)\]\s*$/i.test(optText)) {
      correct = true;
    }
    return {
      id: explicitM[1].toLowerCase(),
      text: stripMarkdownFormatting(optText),
      isMarkedCorrect: correct,
      explicitDelimiter: true,
    };
  }

  // Match bold or checkbox-prefixed dotless option: "□ A In London", "**A** In London"
  const boldOrCheckM = stripped.match(
    /^(?:\*\*|__)([A-Ea-e])(?:\*\*|__)\s+(.+)$/
  );
  if (boldOrCheckM) {
    return {
      id: boldOrCheckM[1].toLowerCase(),
      text: stripMarkdownFormatting(boldOrCheckM[2]),
      isMarkedCorrect: isChecked,
      explicitDelimiter: true,
    };
  }

  // Match dotless uppercase option (or checkbox-prefixed lowercase): "A In London"
  const dotlessM = stripped.match(
    hasCheckboxMarker ? /^([A-Ea-e])\s+(.+)$/ : /^([A-E])\s+(.+)$/
  );
  if (dotlessM) {
    let optText = dotlessM[2].trim();
    let correct = isChecked;
    const endCheck = optText.match(/\s*(?:\[(?:x|✓|✔)\]|\((?:✓|✔|correct|đúng)\))\s*$/i);
    if (endCheck) {
      correct = true;
      optText = optText.slice(0, endCheck.index).trim();
    }
    return {
      id: dotlessM[1].toLowerCase(),
      text: stripMarkdownFormatting(optText),
      isMarkedCorrect: correct,
      explicitDelimiter: hasCheckboxMarker,
    };
  }

  return null;
}

/**
 * Bóc tách câu hỏi Trắc nghiệm A/B/C/D từ danh sách dòng Markdown/OCR.
 * Hỗ trợ nhiều định dạng: A. / A) / (A) / □ A / A (mất dấu chấm MinerU) / nhiều đáp án trên 1 dòng.
 */
export function extractMultipleChoiceQuestions(
  rawLines: readonly string[],
  explicitAnswers: Record<string, string> = {}
): {
  items: MultipleChoiceItem[];
  answerKey: Record<string, string>;
  hasExplicitKey: boolean;
} | null {
  const expandedLines = rawLines.flatMap((l) => splitInlineMcqSegments(l));
  const cleanLines = expandedLines.map((l) => l.trim()).filter(Boolean);
  if (cleanLines.length < 3) return null;

  const isNextSequentialOptionAhead = (idx: number, expectedLetter: string): boolean => {
    const cand = parseExplicitOptionCandidate(cleanLines[idx]);
    if (!cand || cand.id !== expectedLetter) return false;
    if (cand.explicitDelimiter) return true;
    // For dotless uppercase "A ...", verify "B ..." appears within next 1-3 lines!
    if (expectedLetter === 'a') {
      for (let j = idx + 1; j < Math.min(cleanLines.length, idx + 4); j += 1) {
        const nextCand = parseExplicitOptionCandidate(cleanLines[j]);
        if (nextCand && nextCand.id === 'b') return true;
      }
      return false;
    }
    return true;
  };

  interface WorkingMcq {
    id: string;
    promptLines: string[];
    options: MultipleChoiceOption[];
    markedCorrectId?: string;
  }

  const questions: WorkingMcq[] = [];
  let cur: WorkingMcq | null = null;
  let trailingAnswersMap: Record<string, string> = {};

  const flushCur = () => {
    if (!cur) return;
    const prompt = stripMarkdownFormatting(cur.promptLines.join(' ')).trim();
    if (prompt && cur.options.length >= 2) {
      questions.push({
        ...cur,
        promptLines: [prompt],
      });
    }
    cur = null;
  };

  for (let i = 0; i < cleanLines.length; i += 1) {
    const line = cleanLines[i];
    const singleAnsM = line.match(
      /^(?:answer|answers|key|đáp án)\s*[:\-]\s*\(?([a-e])\)?(?:\b|$)/i
    );
    if (
      singleAnsM &&
      cur &&
      cur.options.some((o) => o.id === singleAnsM[1].toLowerCase())
    ) {
      cur.markedCorrectId = singleAnsM[1].toLowerCase();
      continue;
    }
    if (/^(?:answer|answers|answer\s+key|key|đáp án)\s*:/i.test(line)) {
      trailingAnswersMap = parseExplicitAnswers(cleanLines.slice(i)).map;
      for (const ansLine of cleanLines.slice(i + 1)) {
        const spacePair = ansLine.trim().match(/^(\d{1,2})\s+([a-e])\b/i);
        if (spacePair) {
          trailingAnswersMap[spacePair[1]] = spacePair[2].toLowerCase();
        }
      }
      break;
    }

    const numMatch = line.match(/^(?:\*\*|__)?\(?(?:Q(?:uestion)?\s*)?(\d{1,2})\)?(?:\*\*|__)?[.):\-]?\s+(.+)$/i);
    if (numMatch && !/^[A-Ea-e][.)\]]/.test(line)) {
      const qNum = numMatch[1];
      const stemText = numMatch[2].trim();
      // Skip if this is just a rubric line like "1 Comprehension check"
      if (
        /^(?:comprehension(?:\s+check)?|choose\s+(?:the\s+(?:best|correct)|a,\s*b)|multiple\s+choice|tick\s+the\s+correct)/i.test(
          stripMarkdownFormatting(stemText)
        )
      ) {
        continue;
      }
      flushCur();
      cur = {
        id: qNum,
        promptLines: [stemText],
        options: [],
      };
      continue;
    }

    // Recover un-numbered stem when the next line starts sequential Option A -> B
    if (
      cur &&
      cur.options.length >= 2 &&
      !parseExplicitOptionCandidate(line) &&
      i + 1 < cleanLines.length &&
      isNextSequentialOptionAhead(i + 1, 'a')
    ) {
      flushCur();
      cur = {
        id: String(questions.length + 1),
        promptLines: [line],
        options: [],
      };
      continue;
    }

    const expectedNext = cur
      ? String.fromCharCode(97 + cur.options.length)
      : 'a';
    const optCand = parseExplicitOptionCandidate(line);
    if (
      optCand &&
      ((cur &&
        (optCand.id === expectedNext ||
          (optCand.explicitDelimiter &&
            cur.options.length > 0 &&
            !cur.options.some((o) => o.id === optCand.id)))) ||
        (!cur &&
          questions.length === 0 &&
          optCand.id === 'a' &&
          i > 0 &&
          isNextSequentialOptionAhead(i, 'a')))
    ) {
      if (!cur) {
        // Recover un-numbered first question right before Option A
        const prevStem = cleanLines[i - 1];
        cur = {
          id: String(questions.length + 1),
          promptLines: [prevStem],
          options: [],
        };
      }
      if (isNextSequentialOptionAhead(i, optCand.id) || (cur.options.length > 0 && optCand.id === expectedNext)) {
        cur.options.push({ id: optCand.id, text: optCand.text });
        if (optCand.isMarkedCorrect) {
          cur.markedCorrectId = optCand.id;
        }
        continue;
      }
    }

    // Continuation line for stem (before options start) or wrapped option
    if (cur) {
      if (cur.options.length === 0) {
        cur.promptLines.push(line);
      } else if (!/^\d{1,2}[.):\-]?\s+/.test(line)) {
        const lastOpt = cur.options[cur.options.length - 1];
        if (lastOpt) {
          lastOpt.text = `${lastOpt.text} ${stripMarkdownFormatting(line)}`.trim();
        }
      }
    }
  }
  flushCur();

  if (questions.length === 0) return null;

  // Ensure question IDs are unique ("1", "2", ...)
  const seenIds = new Set<string>();
  const items: MultipleChoiceItem[] = questions.map((q, idx) => {
    let qId = q.id;
    if (seenIds.has(qId)) qId = String(idx + 1);
    seenIds.add(qId);
    return {
      id: qId,
      prompt: q.promptLines[0],
      options: q.options,
    };
  });

  const mergedExplicitAnswers: Record<string, string> = {
    ...trailingAnswersMap,
    ...explicitAnswers,
  };
  const answerKey: Record<string, string> = {};
  questions.forEach((q, idx) => {
    const qId = items[idx].id;
    if (q.markedCorrectId) {
      answerKey[qId] = q.markedCorrectId;
    } else if (mergedExplicitAnswers[qId] || mergedExplicitAnswers[q.id]) {
      const rawAns = (mergedExplicitAnswers[qId] || mergedExplicitAnswers[q.id] || '')
        .trim()
        .toLowerCase();
      const letterMatch = rawAns.match(/^([a-e])\b/);
      if (letterMatch && items[idx].options.some((o) => o.id === letterMatch[1])) {
        answerKey[qId] = letterMatch[1];
      } else {
        const textMatch = items[idx].options.find(
          (o) => o.text.toLowerCase() === rawAns
        );
        if (textMatch) answerKey[qId] = textMatch.id;
      }
    }
  });

  const hasExplicitKey = Object.keys(answerKey).length === items.length;
  return { items, answerKey, hasExplicitKey };
}

function looksLikeMcqQuestionAt(lines: string[], idx: number): boolean {
  const m = lines[idx]?.trim().match(/^(?:\*\*|__)?\(?(\d{1,2})\)?(?:\*\*|__)?[.):\-]?\s+(.+)$/);
  if (!m) return false;
  const inlineSegs = splitInlineMcqSegments(lines[idx]);
  if (inlineSegs.length >= 3) return true;
  let foundA = false;
  let foundB = false;
  for (let j = idx + 1; j < Math.min(lines.length, idx + 8); j += 1) {
    const t = lines[j].trim();
    if (!t) continue;
    if (/^\d{1,2}[.):\-]?\s+\S+/.test(t) && j > idx + 1) break;
    const cand = parseExplicitOptionCandidate(t);
    if (cand?.id === 'a') foundA = true;
    if (cand?.id === 'b' && foundA) {
      foundB = true;
      break;
    }
  }
  return foundA && foundB;
}

function splitSectionIntoActivities(
  sectionTitle: string,
  inlineInstruction: string,
  lines: string[]
): RawActivityBlock[] {
  const nonEmpty = lines.map((l) => l.trimEnd());
  // If section already had inlineInstruction (e.g., "## CHAPTER 1 Are the sentences true or false?"),
  // check if there are sub-exercises inside; if not, treat entire section as 1 activity.
  const subStartIndices: number[] = [];

  for (let i = 0; i < nonEmpty.length; i++) {
    const trimmed = nonEmpty[i].trim();
    if (!trimmed) continue;

    // Sub-heading inside section (### ...)
    if (/^#{2,4}\s+/.test(trimmed)) {
      subStartIndices.push(i);
      continue;
    }

    // Outer numbered exercise: "1 Read...", "2 **DECODE** ...", "3. RESEARCH: ..."
    const exMatch = trimmed.match(/^(\d+)[.)]?\s+(.+)$/);
    if (exMatch) {
      const rest = exMatch[2].trim();
      if (ACTIVITY_START_VERB_RE.test(rest)) {
        // Avoid splitting inner numbered questions like "1. Find the..." unless it's clearly a new exercise
        // Heuristic: if previous non-empty line was a question item of same numbering sequence, skip unless it has bold keyword or starts at 1 or follows blank line + long instruction
        const num = Number(exMatch[1]);
        const hasKeyword =
          /\*\*(?:RESEARCH|DECODE|THINK\s+CRITICALLY|COMMUNICATE|CREATE|WORD\s*SQUARE|WORD\s*SEARCH|VOCABULARY)\*\*/i.test(rest) ||
          /^(?:RESEARCH|DECODE|THINK\s+CRITICALLY|COMMUNICATE|CREATE|WORD\s*SQUARE|WORD\s*SEARCH|VOCABULARY)\b/i.test(rest);
        const prevLine = i > 0 ? nonEmpty[i - 1].trim() : '';
        const prevIsShortQuestion = /^\d+[.)]\s+/.test(prevLine) && prevLine.length < 130;
        const looksLikeInstruction =
          hasKeyword ||
          /(?:sentences?|questions?|words?|order|match|underline|profile|discussion|conversation|journey|partner|exercise|below|above|following|back cover|imagine|true or false|word\s*square|word\s*search)/i.test(
            rest
          );

        if (looksLikeInstruction && (!prevIsShortQuestion || num === 1 || hasKeyword)) {
          // Do NOT split numbered MCQ questions (e.g. "1 Complete the sentence... A ... B ... C ...")
          // when they share the same Comprehension/MCQ sequence!
          const isMcqItem = looksLikeMcqQuestionAt(nonEmpty, i);
          const prevSubIsMcq =
            subStartIndices.length > 0 &&
            looksLikeMcqQuestionAt(nonEmpty, subStartIndices[subStartIndices.length - 1]);
          if (isMcqItem && (prevSubIsMcq || num > 1)) {
            continue;
          }
          subStartIndices.push(i);
        }
      }
    }
  }

  if (subStartIndices.length === 0) {
    const { explicitType, correction, cleanedLines } = resolveExplicitTypeDirective(nonEmpty);
    const firstNonEmptyIdx = cleanedLines.findIndex((l) => l.trim().length > 0);
    if (firstNonEmptyIdx === -1 && !inlineInstruction) return [];
    const firstLineTrimmed = firstNonEmptyIdx >= 0 ? cleanedLines[firstNonEmptyIdx].trim() : '';
    const firstIsListItemOrTable =
      firstLineTrimmed.startsWith('|') ||
      /^\*{0,2}\(?\d{1,2}\)?[.):\-]?\*{0,2}\s+\S+/.test(firstLineTrimmed) ||
      /^\(?[a-zA-Z]\)?[.):\-]\s+\S+/.test(firstLineTrimmed);
    const shouldConsumeFirstAsInstruction =
      !inlineInstruction && firstNonEmptyIdx >= 0 && !firstIsListItemOrTable;
    const instruction =
      inlineInstruction ||
      (shouldConsumeFirstAsInstruction
        ? stripMarkdownFormatting(firstLineTrimmed)
        : sectionTitle);
    const bodyLines = shouldConsumeFirstAsInstruction
      ? cleanedLines.slice(firstNonEmptyIdx + 1)
      : cleanedLines;
    return [
      {
        title: `${sectionTitle} Check`,
        instruction,
        bodyLines,
        explicitType, correction,
        rawBlock: [inlineInstruction, ...nonEmpty].filter(Boolean).join('\n').trim(),
      },
    ];
  }

  const blocks: RawActivityBlock[] = [];
  // If there was content before first sub-activity and inlineInstruction existed
  if (inlineInstruction && subStartIndices[0] > 0) {
    const preLines = nonEmpty.slice(0, subStartIndices[0]).filter((l) => l.trim());
    if (preLines.length > 0) {
      blocks.push({
        title: `${sectionTitle} Check`,
        instruction: inlineInstruction,
        bodyLines: preLines,
        rawBlock: [inlineInstruction, ...preLines].join('\n').trim(),
      });
    }
  }

  for (let k = 0; k < subStartIndices.length; k++) {
    const start = subStartIndices[k];
    const end = k + 1 < subStartIndices.length ? subStartIndices[k + 1] : nonEmpty.length;
    const slice = nonEmpty.slice(start, end);
    const firstLine = slice[0].trim().replace(/^#{2,4}\s+/, '');
    const restLines = slice.slice(1);
    const numMatch = firstLine.match(/^(\d+)[.)]?\s+/);
    const tagMatch = firstLine.match(/\b(RESEARCH|DECODE|THINK CRITICALLY|COMMUNICATE|CREATE)\b/i);
    const exNum = numMatch ? numMatch[1] : String(k + 1);
    const title = tagMatch
      ? `Exercise ${exNum} (${tagMatch[1].toUpperCase()})`
      : `Exercise ${exNum}`;
    blocks.push({
      title,
      instruction: stripMarkdownFormatting(firstLine),
      bodyLines: restLines,
      rawBlock: slice.join('\n').trim(),
    });
  }

  return blocks;
}

// ============================================================================
// INLINE CHOICE CONVERTER (*A / B* and unitalicized A / B)
// ============================================================================

function parseInlineChoiceLine(rawLine: string): {
  template: string;
  options: [string, string];
} | null {
  const line = rawLine.trim();
  if (!line.includes('/')) return null;

  // Case 1: Italicized or bold pair: *first-class / steerage* or **A / B**
  const italicMatch = line.match(/(\*{1,2})([^*]+?)\s*\/\s*([^*]+?)\1/);
  if (italicMatch) {
    const optA = italicMatch[2].trim();
    const optB = italicMatch[3].trim();
    if (optA && optB) {
      const template = line.replace(italicMatch[0], `{{${optA}|${optB}}}`);
      return { template, options: [optA, optB] };
    }
  }

  // Case 2: Unitalicized pair: "to Ellis Island / Manhattan Island." or "people's eyes / hands."
  const slashIdx = line.indexOf('/');
  const leftPart = line.slice(0, slashIdx).trimEnd();
  const rightPart = line.slice(slashIdx + 1).trimStart();

  // Check capitalized multi-word proper noun on both sides (e.g., "Ellis Island / Manhattan Island")
  const rightCapMatch = rightPart.match(/^([A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+)*)/);
  const leftCapMatch = leftPart.match(/([A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+)*)$/);

  let optA = '';
  let optB = '';
  let leftPrefix = leftPart;
  let rightSuffix = rightPart;

  if (rightCapMatch && leftCapMatch && (rightCapMatch[1].includes(' ') || leftCapMatch[1].includes(' '))) {
    optA = leftCapMatch[1].trim();
    optB = rightCapMatch[1].trim();
    leftPrefix = leftPart.slice(0, leftPart.length - optA.length);
    rightSuffix = rightPart.slice(optB.length);
  } else {
    // 1 word (or hyphenated word) immediately before and after '/'
    const leftWord = leftPart.match(/([A-Za-z0-9'-]+)$/);
    const rightWord = rightPart.match(/^([A-Za-z0-9'-]+)/);
    if (!leftWord || !rightWord) return null;
    optA = leftWord[1].trim();
    optB = rightWord[1].trim();
    leftPrefix = leftPart.slice(0, leftPart.length - optA.length);
    rightSuffix = rightPart.slice(optB.length);
  }

  if (!optA || !optB) return null;
  const template = `${leftPrefix}{{${optA}|${optB}}}${rightSuffix}`.replace(/\s+/g, ' ').trim();
  return { template, options: [optA, optB] };
}

// ============================================================================
// WORD BANK EXTRACTOR
// ============================================================================

function extractWordBankFromInstruction(instruction: string): string[] {
  // e.g., "Complete the sentences with looked, sounded, or felt." or "*looked*, *sounded*, or *felt*"
  const m = instruction.match(/\bwith\s+(.+?)\.?$/i);
  if (!m) return [];
  let tail = m[1].trim();
  const colonIdx = tail.indexOf(':');
  if (colonIdx > 0 && colonIdx < tail.length - 1) {
    tail = tail.slice(colonIdx + 1).trim();
  }
  // Avoid generic phrases like "the correct words" / "the words below"
  if (/^(?:the\s+)?(?:correct\s+)?words?\b/i.test(tail)) return [];
  const parts = tail
    .split(/\s*,\s*(?:and|or)\s+|\s*,\s*|\s+(?:and|or)\s+/i)
    .map((p) => stripMarkdownFormatting(p).replace(/[.!?]+$/, '').trim())
    .filter((p) => p.length > 0 && p.length <= 30);
  return parts.length >= 2 ? parts : [];
}

function parseWordBankLine(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  // Don't treat a numbered sentence or sentence ending with period/question mark as a word bank
  if (/^\d+[.)]\s+/.test(trimmed)) return null;
  if (/[.!?]$/.test(trimmed) && !/\*[^*]+\*\s+\*[^*]+\*/.test(trimmed)) return null;
  if (trimmed.includes('___') || trimmed.includes('{{')) return null;

  // 1. Multiple italicized phrases: *1908* *in winter* *November 2* *October 5* *three weeks*
  const italicItems = Array.from(trimmed.matchAll(/\*([^*]+)\*/g))
    .map((m) => m[1].trim())
    .filter(Boolean);
  if (italicItems.length >= 2) {
    return italicItems;
  }

  // 2. Pipe or comma or bullet separated: "bunk bed | cabin | deck" or "bunk bed, cabin, deck"
  if (/[|,•·]/.test(trimmed)) {
    const items = trimmed
      .split(/\s*[|,•·]\s*/)
      .map((s) => stripMarkdownFormatting(s).trim())
      .filter(Boolean);
    if (items.length >= 2 && items.every((w) => w.length <= 35)) {
      return items;
    }
  }

  // 3. Space-separated word bank line (e.g., "Angelina Carolina Matteo Rosalia Vincenzo" or "bunk bed cabin deck flag gangplank pillow")
  const plain = stripMarkdownFormatting(trimmed);
  // Protect known multi-word phrases with placeholder before splitting by whitespace
  let protectedLine = plain;
  const placeholders: Array<{ key: string; val: string }> = [];
  KNOWN_MULTI_WORD_BANK_PHRASES.forEach((phrase, idx) => {
    const re = new RegExp(`\\b${phrase.replace(/\s+/g, '\\s+')}\\b`, 'gi');
    protectedLine = protectedLine.replace(re, (match) => {
      const key = `__MWP_${idx}__`;
      placeholders.push({ key, val: match });
      return key;
    });
  });

  const rawTokens = protectedLine.split(/\s{2,}|\t|\s+/).filter(Boolean);
  if (rawTokens.length >= 3 && rawTokens.length <= 15 && plain.length <= 140) {
    return rawTokens.map((t) => {
      const found = placeholders.find((p) => p.key === t);
      return found ? found.val : t;
    });
  }

  return null;
}

// ============================================================================
// MAIN CLASSIFIER FOR A SINGLE ACTIVITY BLOCK
// ============================================================================

interface ActivityParseContext {
  sectionCategory: ReadingSectionCategory;
  previousDecodeMatches?: Array<{ word: string; snippet: string }>;
  previousMatchingWords?: WordSearchWordInput[];
  sectionModelProfile?: { title: string; text: string };
}

function parseSingleActivityBlock(
  block: RawActivityBlock,
  sortOrder: number,
  ctx: ActivityParseContext
): {
  draft: ParsedReadingActivityDraft;
  decodeMatches?: Array<{ word: string; snippet: string }>;
  matchingWords?: WordSearchWordInput[];
  extractedModelProfile?: { title: string; text: string };
} {
  const directiveResolved = resolveExplicitTypeDirective(block.bodyLines);
  const explicitType = block.explicitType ?? directiveResolved.explicitType;
  const { bodyLines, answerLines } = extractExplicitAnswerBlock(directiveResolved.cleanedLines);
  const { map: explicitAnswers, list: answerList } = parseExplicitAnswers(answerLines);
  const rawNonEmptyLines = bodyLines.map((l) => l.trim()).filter(Boolean);
  const blockExampleExtracted = extractLeadingExampleSentence(rawNonEmptyLines);
  const blockExampleText = blockExampleExtracted.exampleText;
  const nonEmptyLines = blockExampleText
    ? blockExampleExtracted.remainingLines
    : rawNonEmptyLines;
  const instrLower = block.instruction.toLowerCase();
  const warnings: string[] = [];

  // When teacher explicitly declares `[type: ...]`, delegate directly to the typed parser
  // so every format (matching `|`, fill_word_bank `____ | key`, ordering `Order:`, multi_select `[x]`,
  // true_false `(T)/(F)/(Đúng)/(Sai)`, multiple_choice `Answer: A`, short_answer) matches 100%.
  if (explicitType) {
    const cleanBodyForTyped = directiveResolved.cleanedLines.join('\n').trim();
    if (explicitType === 'true_false') {
      // Allow Vietnamese markers (Đúng)/(Sai) and proceed to enhanced RULE 3 below
    } else {
      const typed = parseBulkTypedActivityContent(explicitType, cleanBodyForTyped);
      if (typed) {
        const isManual =
          explicitType === 'short_answer' || explicitType === 'writing_project';
        return {
          draft: {
            tempId: nextTempId('act'),
            sort_order: sortOrder,
            title: block.title,
            instruction: block.instruction,
            activity_type: explicitType,
            grading_mode: isManual ? 'manual' : 'auto',
            payload: typed.payload,
            answer_key: isManual ? null : typed.answerKey,
            confidence: 1,
            warnings:
              !isManual && !typed.answerKey
                ? ['Chưa nhận diện đủ đáp án — bạn có thể bổ sung trực tiếp sau khi lưu.']
                : [],
            rawBlock: block.rawBlock,
          },
        };
      }
    }
  }

  const numberedItems = nonEmptyLines
    .map((l) => {
      const m = l.match(/^(\d+)[.)]\s+(.+)$/);
      if (!m || m[1] === '0') return null;
      return { id: m[1], text: m[2].trim(), raw: l };
    })
    .filter((x): x is { id: string; text: string; raw: string } => Boolean(x));

  const letterItems = nonEmptyLines
    .map((l) => {
      const m = l.match(/^([a-z])[.)]\s+(.+)$/i);
      return m ? { id: m[1].toLowerCase(), text: m[2].trim(), raw: l } : null;
    })
    .filter((x): x is { id: string; text: string; raw: string } => Boolean(x));

  // --------------------------------------------------------------------------
  // RULE 1: writing_project
  // --------------------------------------------------------------------------
  const isWritingProject =
    (/\b(?:create|write a (?:short )?(?:profile|paragraph|essay|letter|email|story|review|summary))\b/i.test(
      instrLower
    ) &&
      numberedItems.length === 0) ||
    (ctx.sectionCategory === 'project' &&
      /\b(?:create|write)\b/i.test(instrLower) &&
      numberedItems.length === 0);

  if (isWritingProject) {
    const payload: WritingProjectPayload = {
      model_profile: ctx.sectionModelProfile
        ? {
            title: `Model Profile: ${ctx.sectionModelProfile.title}`,
            text: ctx.sectionModelProfile.text,
          }
        : undefined,
      prompt_hint:
        nonEmptyLines.join(' ').trim() ||
        'Write 4–6 sentences based on the instructions above.',
      placeholder: 'Start writing your response here...',
    };
    return {
      draft: {
        tempId: nextTempId('act'),
        sort_order: sortOrder,
        title: block.title,
        instruction: block.instruction,
        activity_type: 'writing_project',
        grading_mode: 'teacher_review',
        payload,
        answer_key: null,
        confidence: 0.94,
        warnings,
        rawBlock: block.rawBlock,
      },
    };
  }

  // --------------------------------------------------------------------------
  // RULE 2: text_highlight (DECODE)
  // --------------------------------------------------------------------------
  if (
    /\b(?:decode|underline|circle|highlight)\b.*\bthe words?\b/i.test(instrLower) &&
    nonEmptyLines.length > 0
  ) {
    // Extract target words from instruction: "the words her, his, and him"
    const afterWords = block.instruction.match(/\bthe words?\s+(.+?)\.?$/i)?.[1] ?? '';
    const targetWords = afterWords
      .split(/\s*,\s*(?:and|or)\s+|\s*,\s*|\s+(?:and|or)\s+/i)
      .map((w) => stripMarkdownFormatting(w).replace(/[.!?"'()]+/g, '').trim().toLowerCase())
      .filter((w) => w.length > 0 && w.length <= 20);

    const passageText = stripMarkdownFormatting(nonEmptyLines.join(' '));
    const tokens = tokenizeHighlightPassage(passageText);
    const targetSet = new Set(targetWords);
    const matchedIndices: string[] = [];
    const decodeMatches: Array<{ word: string; snippet: string }> = [];

    tokens.forEach((tok) => {
      const cleanWord = tok.wordCore.toLowerCase();
      if (targetSet.has(cleanWord)) {
        matchedIndices.push(String(tok.index));
        const prevWord = tokens[tok.index - 1]?.raw ?? '';
        const nextWord = tokens[tok.index + 1]?.raw ?? '';
        const snippet = [prevWord, tok.raw, nextWord]
          .filter(Boolean)
          .join(' ')
          .replace(/^[.,;:!?]+|[.,;:!?]+$/g, '');
        decodeMatches.push({ word: cleanWord, snippet: `${cleanWord} ("${snippet}")` });
      }
    });

    if (matchedIndices.length === 0) {
      warnings.push('Không tìm thấy từ mục tiêu khớp trong đoạn văn — vui lòng kiểm tra lại.');
    }

    const payload: TextHighlightPayload = {
      text: passageText,
      target_hint: targetWords.join(', '),
    };
    return {
      draft: {
        tempId: nextTempId('act'),
        sort_order: sortOrder,
        title: block.title,
        instruction: block.instruction,
        activity_type: 'text_highlight',
        grading_mode: 'auto',
        payload,
        answer_key: matchedIndices.length > 0 ? matchedIndices : null,
        confidence: matchedIndices.length > 0 ? 0.96 : 0.78,
        warnings,
        rawBlock: block.rawBlock,
      },
      decodeMatches,
    };
  }

  // --------------------------------------------------------------------------
  // RULE 2b: Word Search / Word Square (lưu dưới text_highlight variant='word_search')
  // --------------------------------------------------------------------------
  if (isWordSearchActivityBlock(nonEmptyLines, block.instruction)) {
    const targetWords = extractWordSearchTargetWords(
      nonEmptyLines,
      block.instruction,
      ctx.previousMatchingWords ?? []
    );

    if (targetWords.length >= 2) {
      const built = buildReadingWordSearchPayload(
        targetWords,
        block.instruction,
        `${block.title}:${sortOrder}`
      );
      return {
        draft: {
          tempId: nextTempId('act'),
          sort_order: sortOrder,
          title: block.title,
          instruction: block.instruction,
          activity_type: 'text_highlight',
          grading_mode: 'auto',
          payload: built.payload,
          answer_key: built.answerKey,
          confidence: 0.96,
          warnings,
          rawBlock: block.rawBlock,
        },
      };
    }

    warnings.push(
      'Nhận diện khung Word Square nhưng chưa tìm thấy danh sách từ cần tìm — Giáo viên vui lòng nhập danh sách từ ở nút Sửa nội dung bài tập.'
    );
    const emptyBuilt = buildReadingWordSearchPayload([], block.instruction);
    return {
      draft: {
        tempId: nextTempId('act'),
        sort_order: sortOrder,
        title: block.title,
        instruction: block.instruction,
        activity_type: 'text_highlight',
        grading_mode: 'auto',
        payload: emptyBuilt.payload,
        answer_key: null,
        confidence: 0.85,
        warnings,
        rawBlock: block.rawBlock,
      },
    };
  }

  // --------------------------------------------------------------------------
  // RULE 2c: multiple_choice (A/B/C[/D] trắc nghiệm — PHẢI chạy trước Matching/Ordering!)
  // --------------------------------------------------------------------------
  const completeMap = numberedItems.length > 0 && new Set(numberedItems.map(it => it.id)).size === numberedItems.length &&
    Object.keys(explicitAnswers).length === numberedItems.length &&
    numberedItems.every(it => explicitAnswers[it.id]);
  const twoColumns = numberedItems.length >= 2 && letterItems.length >= 2 &&
    new Set(letterItems.map(it => it.id)).size === letterItems.length &&
    nonEmptyLines.indexOf(numberedItems.at(-1)!.raw) < nonEmptyLines.indexOf(letterItems[0].raw);
  const matchingKey = twoColumns && completeMap &&
    numberedItems.every(it => letterItems.some(option => option.id === explicitAnswers[it.id].toLowerCase()));
  const hasCheckboxes = nonEmptyLines.some((l) => /\[[\sx✓]?\]/i.test(l));
  const selectStatements = hasCheckboxes ||
    /check\s*(?:\([✓x]\)|[✓x]|(?:the|all)\s+(?:true|correct|right)\b)|tick|select.*(?:correct|true)\s+sentences?/i.test(instrLower);
  const looksLikeTrueFalse =
    explicitType === 'true_false' ||
    TRUE_FALSE_HINT_RE.test(instrLower) ||
    (!explicitType && completeMap && !letterItems.length && !selectStatements &&
      numberedItems.every(it => !/_{2,}|\{\{|\//u.test(it.text) && truthAnswer(explicitAnswers[it.id]))) ||
    (numberedItems.length >= 2 &&
      numberedItems.every((it) => INLINE_TF_MARKER_RE.test(it.text)));

  if (
    explicitType === 'multiple_choice' ||
    (!explicitType && !looksLikeTrueFalse && !matchingKey)
  ) {
    const mcq = extractMultipleChoiceQuestions(nonEmptyLines, explicitAnswers);
    if (mcq && mcq.items.length >= 1) {
      if (!mcq.hasExplicitKey) {
        warnings.push(
          'Chưa có đáp án trắc nghiệm (answer_key = null) — Thầy/cô có thể tick chọn đáp án A/B/C/D ngay trên màn hình Xem trước hoặc Nhập Đáp Án Hàng Loạt.'
        );
      }
      const payload: MultipleChoicePayload = {
        items: mcq.items,
      };
      return {
        draft: {
          tempId: nextTempId('act'),
          sort_order: sortOrder,
          title: block.title,
          instruction: block.instruction,
          activity_type: 'multiple_choice',
          grading_mode: 'auto',
          payload,
          answer_key: mcq.hasExplicitKey ? mcq.answerKey : null,
          confidence: explicitType ? 1 : 0.96,
          warnings,
          rawBlock: block.rawBlock,
        },
      };
    }
  }

  // --------------------------------------------------------------------------
  // RULE 3: true_false (chấp nhận True/False, True or False, T/F, Đúng/Sai, [type: true_false], hoặc dòng kết thúc bằng (T)/(F)/(Đúng)/(Sai))
  // --------------------------------------------------------------------------
  if (looksLikeTrueFalse && numberedItems.length >= 1) {
    const keyMap: Record<string, boolean> = {};
    const explanations: Record<string, string> = {};
    let hasRewrites = false;
    const items = numberedItems.map((it) => {
      let text = it.text;
      const inlineTf = text.match(INLINE_TF_MARKER_RE);
      if (inlineTf) {
        const parsedVal = parseTfToken(inlineTf[1] || inlineTf[2]);
        if (parsedVal !== null) keyMap[it.id] = parsedVal;
        text = text.slice(0, inlineTf.index).trim();
      } else if (explicitAnswers[it.id]) {
        const parsed = truthAnswer(explicitAnswers[it.id]);
        if (parsed) keyMap[it.id] = parsed.value;
        if (parsed?.explanation) explanations[it.id] = parsed.explanation;
        if (parsed?.correction) hasRewrites = true;
      }
      return { id: it.id, text: stripMarkdownFormatting(text) };
    });

    const answeredCount = Object.keys(keyMap).length;
    const hasKey = answeredCount > 0 && answeredCount === items.length;
    if (!hasKey) {
      warnings.push(
        answeredCount === 0
          ? 'Chưa có đáp án Đúng/Sai — có thể tích chọn trực tiếp sau khi lưu.'
          : `Mới nhận diện ${answeredCount}/${items.length} đáp án Đúng/Sai — kiểm tra các câu còn thiếu.`
      );
    }

    const correction = block.correction ?? directiveResolved.correction ?? (hasRewrites ? true : undefined);
    const payload: TrueFalsePayload = { items, ...(correction !== undefined ? { require_false_reason: correction } : {}) };
    return {
      draft: {
        tempId: nextTempId('act'),
        sort_order: sortOrder,
        title: block.title,
        instruction: block.instruction,
        activity_type: 'true_false',
        grading_mode: 'auto',
        payload,
        answer_key: answeredCount > 0 ? keyMap : null,
        ...(Object.keys(explanations).length ? { item_explanations: explanations } : {}),
        confidence: explicitType ? 1 : 0.96,
        warnings,
        rawBlock: block.rawBlock,
      },
    };
  }

  // --------------------------------------------------------------------------
  // RULE 4: multi_select
  // --------------------------------------------------------------------------
  const selectedIds = answerList.length > 0 && new Set(answerList).size === answerList.length &&
    answerList.every(id => numberedItems.some(it => it.id === id)) ? answerList : [];
  if (selectStatements && numberedItems.length >= 2) {
    // Detect max_select from instruction (e.g. "four correct sentences", "3 true sentences")
    let maxSelect: number | undefined;
    const countMatch = instrLower.match(
      /\b(one|two|three|four|five|six|seven|eight|\d+)\s+(?:correct|true)\b/i
    );
    if (countMatch) {
      const raw = countMatch[1].toLowerCase();
      maxSelect = NUMBER_WORD_MAP[raw] ?? (Number(raw) || undefined);
    }

    const checkedIds: string[] = [];
    const items = numberedItems.map((it) => {
      const isChecked = /\[(?:x|✓)\]/i.test(it.text);
      if (isChecked) checkedIds.push(it.id);
      const cleaned = stripMarkdownFormatting(
        it.text.replace(/\s*\[[\sx✓]?\]\s*/gi, ' ').replace(/\s+/g, ' ').trim()
      );
      return { id: it.id, text: cleaned };
    });

    if (!checkedIds.length && selectedIds.length) {
      checkedIds.push(...selectedIds);
    } else if (!checkedIds.length && completeMap && numberedItems.every(it => truthAnswer(explicitAnswers[it.id]))) {
      checkedIds.push(...numberedItems.filter(it => truthAnswer(explicitAnswers[it.id])?.value).map(it => it.id));
    } else if (checkedIds.length === 0 && !answerList.length && Object.keys(explicitAnswers).length > 0) {
      Object.keys(explicitAnswers).forEach((k) => {
        if (/^\d+$/.test(k)) checkedIds.push(k);
      });
    }

    if (checkedIds.length === 0) {
      warnings.push('Chưa có đáp án chọn (answer_key = null) — có thể tích chọn ngay ở màn hình Xem trước.');
    }

    const payload: MultiSelectPayload = {
      ...(maxSelect ? { max_select: maxSelect } : {}),
      items,
    };
    return {
      draft: {
        tempId: nextTempId('act'),
        sort_order: sortOrder,
        title: block.title,
        instruction: block.instruction,
        activity_type: 'multi_select',
        grading_mode: 'auto',
        payload,
        answer_key: checkedIds.length > 0 ? checkedIds : null,
        confidence: 0.95,
        warnings,
        rawBlock: block.rawBlock,
      },
    };
  }

  // --------------------------------------------------------------------------
  // RULE 5: inline_choice
  // --------------------------------------------------------------------------
  const parsedSlashItems = numberedItems
    .map((it) => {
      const res = parseInlineChoiceLine(it.text);
      return res ? { id: it.id, ...res } : null;
    })
    .filter((x): x is { id: string; template: string; options: [string, string] } => Boolean(x));

  if (
    (/choose the correct words?|circle the correct/i.test(instrLower) &&
      parsedSlashItems.length >= 1) ||
    parsedSlashItems.length >= 2 ||
    (completeMap && parsedSlashItems.length === numberedItems.length &&
      parsedSlashItems.every(item => resolveInlineChoiceFromInput(item, explicitAnswers[item.id])))
  ) {
    const keyMap: Record<string, string> = {};
    parsedSlashItems.forEach((it) => {
      if (explicitAnswers[it.id]) {
        const option = resolveInlineChoiceFromInput(it, explicitAnswers[it.id]);
        if (option) keyMap[it.id] = option;
      }
    });
    const hasKey = Object.keys(keyMap).length === parsedSlashItems.length;
    if (!hasKey) {
      warnings.push('Chưa có đáp án chọn từ (answer_key = null) — có thể chọn ngay ở màn hình Xem trước.');
    }

    const payload: InlineChoicePayload = {
      items: parsedSlashItems,
    };
    return {
      draft: {
        tempId: nextTempId('act'),
        sort_order: sortOrder,
        title: block.title,
        instruction: block.instruction,
        activity_type: 'inline_choice',
        grading_mode: 'auto',
        payload,
        answer_key: hasKey ? keyMap : null,
        confidence: 0.95,
        warnings,
        rawBlock: block.rawBlock,
      },
    };
  }

  // --------------------------------------------------------------------------
  // RULE 6: matching (chuẩn 1./a., bảng Markdown, và OCR MinerU mất dấu chấm)
  // --------------------------------------------------------------------------
  const inheritsDecode =
    /\bmatch\b/i.test(instrLower) &&
    /from\s+exercise\s+\d+|underlined\s+words?/i.test(instrLower) &&
    letterItems.length === 0 &&
    Boolean(ctx.previousDecodeMatches && ctx.previousDecodeMatches.length > 0);

  const smartMatching =
    numberedItems.length >= 2 && letterItems.length >= 2
      ? {
          leftItems: numberedItems.map((it) => ({
            id: it.id,
            text: stripMarkdownFormatting(it.text),
          })),
          rightItems: letterItems.map((it) => ({
            id: it.id,
            text: stripMarkdownFormatting(it.text),
          })),
        }
      : !inheritsDecode
        ? extractMatchingPairsFromLines(nonEmptyLines, block.instruction)
        : null;

  if (smartMatching || (inheritsDecode && numberedItems.length >= 2)) {
    const leftItems = smartMatching
      ? smartMatching.leftItems
      : numberedItems.map((it) => ({
          id: it.id,
          text: stripMarkdownFormatting(it.text),
        }));

    const rightItems = inheritsDecode
      ? (ctx.previousDecodeMatches ?? []).map((m, idx) => ({
          id: String.fromCharCode(97 + idx),
          text: m.snippet,
        }))
      : smartMatching!.rightItems;

    if (inheritsDecode) {
      warnings.push(
        `Đã tự động kế thừa ${rightItems.length} từ gạch chân từ bài DECODE ngay phía trước làm cột phải.`
      );
    }

    const keyMap: Record<string, string> = {};
    leftItems.forEach((l) => {
      if (explicitAnswers[l.id]) {
        keyMap[l.id] = explicitAnswers[l.id].toLowerCase();
      }
    });
    const hasKey = Object.keys(keyMap).length === leftItems.length;
    if (!hasKey) {
      warnings.push('Chưa có đáp án nối cặp (answer_key = null).');
    }

    const payload: MatchingPayload = {
      left_items: leftItems,
      right_items: rightItems,
    };
    const rightById = new Map(rightItems.map((r) => [r.id.toLowerCase(), r.text]));
    const matchingWords: WordSearchWordInput[] = leftItems
      .map((l) => {
        const cleanW = l.text.replace(/^\d+[.)]\s*/, '').trim();
        const k = keyMap[l.id]?.toLowerCase();
        const hint = k ? rightById.get(k) : undefined;
        return { word: cleanW, ...(hint ? { hint } : {}) };
      })
      .filter((w) => w.word.length >= 2);
    return {
      draft: {
        tempId: nextTempId('act'),
        sort_order: sortOrder,
        title: block.title,
        instruction: block.instruction,
        activity_type: 'matching',
        grading_mode: 'auto',
        payload,
        answer_key: hasKey ? keyMap : null,
        confidence: 0.95,
        warnings,
        rawBlock: block.rawBlock,
      },
      matchingWords,
    };
  }

  // --------------------------------------------------------------------------
  // RULE 7: ordering (auto vs opinion_only)
  // --------------------------------------------------------------------------
  const isOrderingInstruction =
    /put.*in\s+(?:the\s+)?(?:correct\s+)?order|\bin\s+order\b|order.*from|\brank\b/i.test(
      instrLower
    );
  const orderRows = letterItems.length ? letterItems : numberedItems;
  const orderIds = orderRows.map((_, i) => explicitAnswers[String(i + 1)]?.toLowerCase());
  const hasOrder = orderRows.length >= 2 && new Set(orderRows.map(row => row.id)).size === orderRows.length &&
    orderRows.length === Object.keys(explicitAnswers).length &&
    new Set(orderIds).size === orderRows.length && orderRows.every(row => orderIds.includes(row.id));
  if (isOrderingInstruction || (letterItems.length >= 3 && numberedItems.length === 0) ||
      (hasOrder && !explicitType && !nonEmptyLines.some(line => /_{2,}|\{\{|<u>/iu.test(line)))) {
    const isOpinion =
      /from\s+hardest\s+to\s+easiest|from\s+most\s+.+\s+to\s+least|your\s+opinion|think\s+about/i.test(
        instrLower
      );

    let topLabel: string | undefined;
    let bottomLabel: string | undefined;
    const scaleMatch = block.instruction.match(/\bfrom\s+([a-z\s]+?)\s+to\s+([a-z\s]+?)(?:[.!?]|$)/i);
    if (scaleMatch) {
      const cap = (s: string) => s.trim().charAt(0).toUpperCase() + s.trim().slice(1);
      topLabel = cap(scaleMatch[1]);
      bottomLabel = cap(scaleMatch[2]);
    }

    let items: Array<{ id: string; label?: string; text: string }> = [];
    if (letterItems.length >= 2) {
      items = letterItems.map((it) => ({
        id: it.id,
        label: it.id,
        text: stripMarkdownFormatting(it.text),
      }));
    } else if (numberedItems.length >= 2) {
      items = numberedItems.map((it) => ({
        id: it.id,
        text: stripMarkdownFormatting(it.text),
      }));
    } else {
      // Split inline italicized items: *saying goodbye to Sicily* *seeing the cabin...*
      const joined = nonEmptyLines.join(' ');
      const italicChunks = Array.from(joined.matchAll(/\*([^*]+)\*/g))
        .map((m) => m[1].trim())
        .filter(Boolean);
      if (italicChunks.length >= 2) {
        items = italicChunks.map((txt, idx) => ({ id: String(idx + 1), text: txt }));
      } else {
        items = nonEmptyLines.map((l, idx) => ({
          id: String(idx + 1),
          text: stripMarkdownFormatting(l.replace(/^[-•*]\s*/, '')),
        }));
      }
    }

    const gradingMode: ReadingGradingMode = isOpinion ? 'opinion_only' : 'auto';
    if (!isOpinion && !hasOrder) {
      warnings.push('Chưa có thứ tự đáp án (answer_key = null) — có thể sắp xếp sẵn ở màn hình Xem trước.');
    }

    const payload: OrderingPayload = {
      ...(topLabel ? { top_label: topLabel } : {}),
      ...(bottomLabel ? { bottom_label: bottomLabel } : {}),
      items,
    };
    return {
      draft: {
        tempId: nextTempId('act'),
        sort_order: sortOrder,
        title: block.title,
        instruction: block.instruction,
        activity_type: 'ordering',
        grading_mode: gradingMode,
        payload,
        answer_key: !isOpinion && hasOrder ? orderIds : null,
        confidence: 0.94,
        warnings,
        rawBlock: block.rawBlock,
      },
    };
  }

  // --------------------------------------------------------------------------
  // RULE 8: fill_word_bank (replace_underlined | cloze_passage | sentence_list)
  // --------------------------------------------------------------------------
  const hasUnderlined = nonEmptyLines.some((l) => /<u>.+?<\/u>/i.test(l));
  const hasBlanks = nonEmptyLines.some((l) => /_{2,}|\{\{\d+\}\}|\.{3,}/.test(l));
  const isFillInstruction =
    /complete the (?:sentences?|text|passage|dialogue|story)|replace the underlined|fill in|odd words/i.test(
      instrLower
    );

  if (isFillInstruction || hasUnderlined || hasBlanks) {
    // Extract Word Bank (from instruction or top line of body)
    let wordBank = extractWordBankFromInstruction(block.instruction);
    let contentLines = [...nonEmptyLines];

    if (wordBank.length === 0 && contentLines.length > 0) {
      const firstLineBank = extractWordBankFromInstruction(contentLines[0]);
      if (firstLineBank.length >= 2) {
        wordBank = firstLineBank;
        contentLines = contentLines.slice(1);
      }
    }

    if (wordBank.length === 0 && contentLines.length > 0) {
      const topBank = parseWordBankLine(contentLines[0]);
      if (topBank && topBank.length >= 2) {
        wordBank = topBank;
        contentLines = contentLines.slice(1);
      }
    }

    // Extract optional example_text (Câu 0 / Example: ...) between word bank and question 1
    const exampleExtracted = extractLeadingExampleSentence(contentLines, {
      allowImplicitBeforeQuestionOne: !blockExampleText,
    });
    const exampleText = blockExampleText ?? exampleExtracted.exampleText;
    contentLines = exampleExtracted.remainingLines;

    const contentNumbered = contentLines
      .map((l) => {
        const m = l.match(/^(\d+)[.)]\s+(.+)$/);
        if (!m || m[1] === '0') return null;
        return { id: m[1], text: m[2].trim() };
      })
      .filter((x): x is { id: string; text: string } => Boolean(x));

    function fillKey(payload: FillWordBankPayload) {
      const ids = payload.blank_ids ?? payload.items?.map(item => item.id) ?? [];
      const key: Record<string, string> = {};
      for (const id of ids) {
        if (explicitAnswers[id]) {
          key[id] = extractAnswerValueForFillWordBankItem(payload, id, explicitAnswers[id], wordBank);
        }
      }
      if (!ids.length || ids.length !== Object.keys(explicitAnswers).length || ids.some(id => !key[id])) {
        warnings.push('Chưa có đủ đáp án điền từ (answer_key = null).');
        return null;
      }
      return key;
    }

    // Variant A: replace_underlined
    if (hasUnderlined || /replace the underlined/i.test(instrLower)) {
      const items = contentNumbered.map((it) => ({
        id: it.id,
        text: it.text, // Keep <u>...</u> intact!
      }));
      const reusable = wordBank.length > 0 && items.length > wordBank.length;
      if (reusable) warnings.push('Tự nhận diện Word Bank dùng lại nhiều lần (reusable = true).');
      const payload: FillWordBankPayload = {
        variant: 'replace_underlined',
        reusable,
        word_bank: wordBank,
        ...(exampleText ? { example_text: exampleText } : {}),
        items,
      };
      return {
        draft: {
          tempId: nextTempId('act'),
          sort_order: sortOrder,
          title: block.title,
          instruction: block.instruction,
          activity_type: 'fill_word_bank',
          grading_mode: 'auto',
          payload,
          answer_key: fillKey(payload),
          confidence: 0.95,
          warnings,
          rawBlock: block.rawBlock,
        },
      };
    }

    // Variant B: cloze_passage (continuous text with {{1}}..{{N}} or ___ or OCR dot-blanks .... and not a numbered list)
    if (contentNumbered.length === 0) {
      const normalizedCloze = normalizeClozePassageTokens(contentLines.join('\n').trim());
      const passage = normalizedCloze.passage;
      const blankIds = normalizedCloze.blankIds;
      const reusable = wordBank.length > 0 && blankIds.length > wordBank.length;
      if (reusable) warnings.push('Tự nhận diện Word Bank dùng lại nhiều lần (reusable = true).');

      const payload: FillWordBankPayload = {
        variant: 'cloze_passage',
        reusable,
        word_bank: wordBank,
        ...(exampleText ? { example_text: exampleText } : {}),
        passage,
        blank_ids: blankIds,
      };
      return {
        draft: {
          tempId: nextTempId('act'),
          sort_order: sortOrder,
          title: block.title,
          instruction: block.instruction,
          activity_type: 'fill_word_bank',
          grading_mode: 'auto',
          payload,
          answer_key: fillKey(payload),
          confidence: 0.94,
          warnings,
          rawBlock: block.rawBlock,
        },
      };
    }

    // Variant C: sentence_list
    const items = contentNumbered.map((it) => ({
      id: it.id,
      text: stripMarkdownFormatting(it.text),
    }));
    const reusable = wordBank.length > 0 && items.length > wordBank.length;
    if (reusable) warnings.push('Tự nhận diện Word Bank dùng lại nhiều lần (reusable = true).');

    const payload: FillWordBankPayload = {
      variant: 'sentence_list',
      reusable,
      word_bank: wordBank,
      ...(exampleText ? { example_text: exampleText } : {}),
      items,
    };
    return {
      draft: {
        tempId: nextTempId('act'),
        sort_order: sortOrder,
        title: block.title,
        instruction: block.instruction,
        activity_type: 'fill_word_bank',
        grading_mode: 'auto',
        payload,
        answer_key: fillKey(payload),
        confidence: 0.94,
        warnings,
        rawBlock: block.rawBlock,
      },
    };
  }

  // --------------------------------------------------------------------------
  // RULE 9: short_answer (dialogue / communicate / research / model profile / open Qs)
  // --------------------------------------------------------------------------
  const dialogueLines = nonEmptyLines
    .map((l) => {
      const m = l.match(/^(?:\*{0,2}(?:Speaker\s+)?([AB])\*{0,2})\s*:\s*(.+)$/i);
      return m ? { speaker: m[1].toUpperCase(), text: stripMarkdownFormatting(m[2]) } : null;
    })
    .filter((x): x is { speaker: string; text: string } => Boolean(x));

  if (dialogueLines.length >= 2) {
    const asksAgree = /agree\s+with\s+most|speaker\s+a\s+or\s+speaker\s+b/i.test(instrLower);
    const payload: ShortAnswerPayload = {
      dialogue_lines: dialogueLines,
      ...(asksAgree
        ? {
            choice_prompt: {
              label: 'Who do you agree with most?',
              options: ['Speaker A', 'Speaker B'],
            },
          }
        : {}),
      questions: [
        {
          id: 'why',
          prompt: asksAgree
            ? 'Why do you agree? (Optional short explanation)'
            : 'Write your response:',
          placeholder: 'Write 1–2 sentences explaining your choice...',
        },
      ],
    };
    return {
      draft: {
        tempId: nextTempId('act'),
        sort_order: sortOrder,
        title: block.title,
        instruction: block.instruction,
        activity_type: 'short_answer',
        grading_mode: 'opinion_only',
        payload,
        answer_key: null,
        confidence: 0.94,
        warnings,
        rawBlock: block.rawBlock,
      },
    };
  }

  const isCommunicate =
    /\bcommunicate\b|with a partner|discuss.*with/i.test(instrLower);
  if (isCommunicate) {
    const payload: ShortAnswerPayload = {
      questions: [
        {
          id: 'notes',
          prompt: 'Speaking notes (Ghi chú ý chính trước khi thảo luận trên lớp):',
          placeholder: 'Write key ideas you want to share...',
        },
      ],
      checklist_label: 'Em đã hoàn thành phần thảo luận với giáo viên/bạn học',
    };
    return {
      draft: {
        tempId: nextTempId('act'),
        sort_order: sortOrder,
        title: block.title,
        instruction: block.instruction,
        activity_type: 'short_answer',
        grading_mode: 'opinion_only',
        payload,
        answer_key: null,
        confidence: 0.92,
        warnings,
        rawBlock: block.rawBlock,
      },
    };
  }

  // Check if this is a Model Profile reading block inside Project (e.g. "1 Read this short profile of Charlie Chaplin")
  const isModelProfileBlock =
    ctx.sectionCategory === 'project' &&
    /\bread\b.*\bprofile\b/i.test(instrLower) &&
    numberedItems.length === 0 &&
    nonEmptyLines.length > 0;

  if (isModelProfileBlock) {
    const profileTitleMatch = block.instruction.match(/profile\s+of\s+([A-Z][a-zA-Z\s'-]+)/i);
    const firstIsShortHeading = nonEmptyLines.length >= 2 && nonEmptyLines[0].length <= 45;
    const profileTitle =
      profileTitleMatch?.[1]?.trim() ||
      (firstIsShortHeading ? stripMarkdownFormatting(nonEmptyLines[0]) : 'Model Profile');
    const profileText = stripMarkdownFormatting(
      (firstIsShortHeading ? nonEmptyLines.slice(1) : nonEmptyLines).join(' ')
    );

    const payload: ShortAnswerPayload = {
      reading_box: { title: profileTitle, text: profileText },
      questions: [],
    };
    return {
      draft: {
        tempId: nextTempId('act'),
        sort_order: sortOrder,
        title: block.title,
        instruction: block.instruction,
        activity_type: 'short_answer',
        grading_mode: 'teacher_review',
        payload,
        answer_key: null,
        confidence: 0.9,
        warnings,
        rawBlock: block.rawBlock,
      },
      extractedModelProfile: { title: profileTitle, text: profileText },
    };
  }

  // Default short_answer
  const questions =
    numberedItems.length > 0
      ? numberedItems.map((it) => ({
          id: it.id,
          prompt: `${it.id}. ${stripMarkdownFormatting(it.text)}`,
        }))
      : nonEmptyLines.length > 0
        ? nonEmptyLines.map((l, idx) => ({
            id: String(idx + 1),
            prompt: stripMarkdownFormatting(l),
          }))
        : [
            {
              id: '1',
              prompt: 'Your answer:',
              placeholder: 'Write your answer here...',
            },
          ];

  const payload: ShortAnswerPayload = { questions };
  return {
    draft: {
      tempId: nextTempId('act'),
      sort_order: sortOrder,
      title: block.title,
      instruction: block.instruction,
      activity_type: 'short_answer',
      grading_mode: 'teacher_review',
      payload,
      answer_key: null,
      confidence: 0.88,
      warnings,
      rawBlock: block.rawBlock,
      ...(!explicitType && numberedItems.length === nonEmptyLines.length && numberedItems.length > 0
        ? { untypedList: true } : {}),
    },
  };
}

// ============================================================================
// JSON INPUT PARSER FOR EXTENSIVE READING
// ============================================================================

function parseReadingJsonInput(raw: string): ParsedReadingBookDraft {
  const parsed = safeParseLooseJson<Record<string, unknown> | unknown[]>(raw);
  if (!parsed.ok) {
    throw new Error(parsed.error);
  }

  const globalWarnings = [...parsed.warnings];
  const root = parsed.data;
  const isArr = Array.isArray(root);
  const rawSections = (
    isArr ? root : Array.isArray((root as Record<string, unknown>).sections) ? (root as Record<string, unknown>).sections : []
  ) as Array<Record<string, unknown>>;

  if (rawSections.length === 0) {
    throw new Error('JSON không có mảng "sections" hợp lệ nào.');
  }

  const sections: ParsedReadingSectionDraft[] = rawSections.map((s, sIdx) => {
    const title = String(s.title ?? `Section ${sIdx + 1}`).trim();
    const category = classifySectionCategory(
      String(s.category ?? title),
      'chapter_check'
    );
    const rawActs = (Array.isArray(s.activities) ? s.activities : []) as Array<
      Record<string, unknown>
    >;
    const activities: ParsedReadingActivityDraft[] = rawActs.map((a, aIdx) => {
      const activity_type = (String(a.activity_type ?? 'short_answer') as ReadingActivityType);
      const grading_mode = (String(
        a.grading_mode ??
          (activity_type === 'short_answer' || activity_type === 'writing_project'
            ? 'teacher_review'
            : 'auto')
      ) as ReadingGradingMode);
      const answer_key = (a.answer_key ?? null) as ReadingAnswerKey;
      const actWarnings: string[] = [];
      if (grading_mode === 'auto' && !answer_key) {
        actWarnings.push('Bài tự chấm chưa có answer_key.');
      }
      return {
        tempId: nextTempId('act'),
        sort_order: typeof a.sort_order === 'number' ? a.sort_order : aIdx + 1,
        title: String(a.title ?? `Exercise ${aIdx + 1}`).trim(),
        instruction: String(a.instruction ?? '').trim(),
        activity_type,
        grading_mode,
        payload: (a.payload ?? {}) as ReadingActivityPayload,
        answer_key,
        confidence: 1,
        warnings: actWarnings,
        rawBlock: JSON.stringify(a, null, 2),
      };
    });

    return {
      tempId: nextTempId('sec'),
      category,
      title,
      sort_order: typeof s.sort_order === 'number' ? s.sort_order : sIdx + 1,
      is_unlocked: s.is_unlocked !== false,
      activities,
    };
  });

  const obj = isArr ? {} : (root as Record<string, unknown>);
  return {
    title: String(obj.title ?? 'Sách Đọc mở rộng mới').trim(),
    level: String(obj.level ?? 'Graded Reader • A2 / B1').trim(),
    description: String(obj.description ?? '').trim(),
    sections,
    globalWarnings,
  };
}

// ============================================================================
// MAIN ENTRY POINT: parseReadingBulkInput
// ============================================================================

export function parseReadingBulkInput(
  rawInput: string,
  meta?: {
    fallbackTitle?: string;
    fallbackLevel?: string;
    contentKind?: 'reading_book' | 'worksheet';
  }
): ParsedReadingBookDraft {
  const isWorksheet = meta?.contentKind === 'worksheet';
  const format = detectInputFormat(rawInput);
  if (format === 'json') {
    const parsedJson = parseReadingJsonInput(rawInput);
    if (isWorksheet) {
      if (!parsedJson.title || /^sách đọc mở rộng mới$/i.test(parsedJson.title)) {
        parsedJson.title = meta?.fallbackTitle?.trim() || 'Phiếu bài tập mới';
      }
      if (/^graded reader/i.test(parsedJson.level)) {
        parsedJson.level = meta?.fallbackLevel?.trim() || '';
      }
    }
    return parsedJson;
  }

  const cleaned = cleanOcrMarkdown(rawInput);
  if (!cleaned) {
    throw new Error('Vui lòng dán nội dung Text, Markdown hoặc JSON trước khi phân tích.');
  }

  const lines = cleaned.split('\n');
  const globalWarnings: string[] = [];

  // 1. Tách thành các raw section candidates
  interface RawSectionChunk {
    rawHeading: string;
    headingLevel: number;
    lines: string[];
  }

  const chunks: RawSectionChunk[] = [];
  let detectedBookTitle = meta?.fallbackTitle?.trim() || '';
  let current: RawSectionChunk | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const header = isSectionHeaderLine(line);
    const headerPlain = header.isHeader ? stripMarkdownFormatting(header.rawText) : '';
    const isSubExerciseHeading =
      header.isHeader &&
      header.level === 3 &&
      Boolean(current) &&
      !CONTAINER_HEADING_RE.test(headerPlain) &&
      !/^(?:chapter|unit|part|think\s+ahead|before\s+(?:you\s+)?read|after\s+reading|focus\s+on|discussion|project|glossary)\b/i.test(
        headerPlain
      );
    if (header.isHeader && !isSubExerciseHeading) {
      // Check if very first H1 is the book title (e.g. "# Ellis Island")
      if (
        chunks.length === 0 &&
        !current &&
        header.level === 1 &&
        !CONTAINER_HEADING_RE.test(stripMarkdownFormatting(header.rawText)) &&
        !/^(?:chapter|unit|part|think ahead|focus on|discussion|project)/i.test(
          stripMarkdownFormatting(header.rawText)
        )
      ) {
        detectedBookTitle = stripMarkdownFormatting(header.rawText);
        continue;
      }

      if (current) chunks.push(current);
      current = { rawHeading: header.rawText, headingLevel: header.level, lines: [] };
    } else {
      if (!current) {
        if (line.trim()) {
          current = {
            rawHeading: isWorksheet ? 'Part 1' : 'Think Ahead',
            headingLevel: 2,
            lines: [line],
          };
        }
      } else {
        current.lines.push(line);
      }
    }
  }
  if (current) chunks.push(current);

  // 2. Bỏ qua container headings rỗng (# ACTIVITIES, # Chapter Check) và build ParsedReadingSectionDraft[]
  const sections: ParsedReadingSectionDraft[] = [];
  let categoryHint: ReadingSectionCategory | undefined;

  for (const ch of chunks) {
    const plainHeading = stripMarkdownFormatting(ch.rawHeading);
    const hasBody = ch.lines.some((l) => l.trim().length > 0);
    const { title, inlineInstruction } = normalizeSectionTitle(ch.rawHeading);

    if (!hasBody && !inlineInstruction && CONTAINER_HEADING_RE.test(plainHeading)) {
      if (/chapter\s+check/i.test(plainHeading)) categoryHint = 'chapter_check';
      continue;
    }

    if (!hasBody && !inlineInstruction) {
      // Skip any other empty container heading
      continue;
    }

    let category = classifySectionCategory(title, categoryHint);
    if (
      isWorksheet &&
      category === 'pre_reading' &&
      !/\b(?:think\s+ahead|before\s+(?:you\s+)?read|pre[\s-]*reading)\b/i.test(title)
    ) {
      category = 'chapter_check';
    }
    const rawBlocks = splitSectionIntoActivities(title, inlineInstruction, ch.lines);

    const activities: ParsedReadingActivityDraft[] = [];
    const ctx: ActivityParseContext = { sectionCategory: category };

    for (let bIdx = 0; bIdx < rawBlocks.length; bIdx++) {
      const res = parseSingleActivityBlock(rawBlocks[bIdx], activities.length + 1, ctx);
      if (res.decodeMatches && res.decodeMatches.length > 0) {
        ctx.previousDecodeMatches = res.decodeMatches;
      }
      if (res.matchingWords && res.matchingWords.length > 0) {
        ctx.previousMatchingWords = res.matchingWords;
      }
      if (res.extractedModelProfile) {
        ctx.sectionModelProfile = res.extractedModelProfile;
      }

      // Project special merge: If previous activity was "1 Read this short profile..." (reading_box with 0 questions)
      // and current activity is "2 Answer the questions..." (short_answer with questions), merge them!
      const prev = activities[activities.length - 1];
      if (
        category === 'project' &&
        prev &&
        prev.activity_type === 'short_answer' &&
        (prev.payload as ShortAnswerPayload).reading_box &&
        ((prev.payload as ShortAnswerPayload).questions?.length ?? 0) === 0 &&
        res.draft.activity_type === 'short_answer' &&
        ((res.draft.payload as ShortAnswerPayload).questions?.length ?? 0) > 0
      ) {
        const mergedPayload: ShortAnswerPayload = {
          reading_box: (prev.payload as ShortAnswerPayload).reading_box,
          questions: (res.draft.payload as ShortAnswerPayload).questions,
        };
        prev.title = 'Exercises 1–2 (Model Profile)';
        prev.instruction = `${prev.instruction} ${res.draft.instruction}`.trim();
        prev.payload = mergedPayload;
        prev.rawBlock = `${prev.rawBlock}\n\n${res.draft.rawBlock}`;
        continue;
      }

      activities.push(res.draft);
    }

    if (activities.length > 0) {
      sections.push({
        tempId: nextTempId('sec'),
        category,
        title,
        sort_order: sections.length + 1,
        is_unlocked: true,
        activities,
      });
    }
  }

  if (sections.length === 0) {
    throw new Error(
      'Không nhận diện được chương hoặc bài tập nào từ văn bản đã dán. Vui lòng thêm tiêu đề dạng "## Chapter 1" hoặc xem mẫu chuẩn.'
    );
  }

  return {
    title:
      detectedBookTitle ||
      (isWorksheet ? 'Phiếu bài tập mới' : 'Sách Đọc mở rộng mới'),
    level:
      meta?.fallbackLevel?.trim() ||
      (isWorksheet ? '' : 'Graded Reader • A2 / B1'),
    description: `Nhập tự động gồm ${sections.length} mục và ${sections.reduce(
      (s, sec) => s + sec.activities.length,
      0
    )} bài tập.`,
    sections,
    globalWarnings,
  };
}

/**
 * Chuyển đổi an toàn 1 Activity sang dạng bài khác ngay trên màn hình Xem trước (Bước 2).
 */
export function convertReadingActivityType(
  draft: ParsedReadingActivityDraft,
  nextType: ReadingActivityType
): ParsedReadingActivityDraft {
  if (draft.activity_type === nextType) return draft;

  // Extract existing items/lines generically so teacher doesn't lose text when switching types
  const extractedLines: string[] = [];
  const p = draft.payload as Record<string, unknown>;
  if (Array.isArray(p.items)) {
    for (const it of p.items as Array<{ text?: string; template?: string }>) {
      const txt = (it.text ?? it.template ?? '').trim();
      if (txt) extractedLines.push(txt);
    }
  } else if (Array.isArray(p.questions)) {
    for (const q of p.questions as Array<{ prompt?: string }>) {
      if (q.prompt) extractedLines.push(q.prompt.replace(/^\d+[.)]\s*/, '').trim());
    }
  } else if (Array.isArray(p.left_items)) {
    for (const l of p.left_items as Array<{ text?: string }>) {
      if (l.text) extractedLines.push(l.text.trim());
    }
  } else if (typeof p.text === 'string' && p.text.trim()) {
    extractedLines.push(p.text.trim());
  } else if (typeof p.passage === 'string' && p.passage.trim()) {
    extractedLines.push(p.passage.trim());
  }

  if (extractedLines.length === 0) {
    extractedLines.push('Sentence 1', 'Sentence 2');
  }

  let nextPayload: ReadingActivityPayload;
  let nextGrading: ReadingGradingMode = 'auto';

  switch (nextType) {
    case 'multiple_choice': {
      const fromRaw = extractMultipleChoiceQuestions(
        draft.rawBlock
          ? draft.rawBlock.split(/\r?\n/)
          : extractedLines.map((l, idx) => (/^\d+[.)]\s+/.test(l) ? l : `${idx + 1}. ${l}`))
      );
      if (fromRaw && fromRaw.items.length > 0) {
        nextPayload = { items: fromRaw.items } satisfies MultipleChoicePayload;
      } else {
        nextPayload = {
          items: extractedLines.map((prompt, i) => ({
            id: String(i + 1),
            prompt,
            options: [
              { id: 'a', text: 'Option A' },
              { id: 'b', text: 'Option B' },
              { id: 'c', text: 'Option C' },
            ],
          })),
        } satisfies MultipleChoicePayload;
      }
      break;
    }
    case 'true_false':
      nextPayload = {
        items: extractedLines.map((text, i) => ({ id: String(i + 1), text })),
      };
      break;
    case 'multi_select':
      nextPayload = {
        items: extractedLines.map((text, i) => ({ id: String(i + 1), text })),
      };
      break;
    case 'fill_word_bank':
      nextPayload = {
        variant: 'sentence_list',
        reusable: false,
        word_bank: ['word1', 'word2'],
        items: extractedLines.map((text, i) => ({ id: String(i + 1), text })),
      };
      break;
    case 'ordering':
      nextPayload = {
        items: extractedLines.map((text, i) => ({
          id: String.fromCharCode(97 + i),
          label: String.fromCharCode(97 + i),
          text,
        })),
      };
      break;
    case 'matching': {
      const smartFromRaw = draft.rawBlock
        ? extractMatchingPairsFromLines(
            draft.rawBlock.split(/\r?\n/),
            draft.instruction
          )
        : null;
      const smartFromLines =
        !smartFromRaw
          ? extractMatchingPairsFromLines(extractedLines, draft.instruction)
          : null;
      const resolvedMatch = smartFromRaw ?? smartFromLines;
      nextPayload = resolvedMatch
        ? {
            left_items: resolvedMatch.leftItems,
            right_items: resolvedMatch.rightItems,
          }
        : {
            left_items: extractedLines.map((text, i) => ({ id: String(i + 1), text })),
            right_items: extractedLines.map((_, i) => ({
              id: String.fromCharCode(97 + i),
              text: `Option ${String.fromCharCode(65 + i)}`,
            })),
          };
      break;
    }
    case 'inline_choice':
      nextPayload = {
        items: extractedLines.map((line, i) => {
          const parsed = parseInlineChoiceLine(line);
          if (parsed) return { id: String(i + 1), ...parsed };
          return {
            id: String(i + 1),
            template: `${line} {{option1|option2}}`,
            options: ['option1', 'option2'] as [string, string],
          };
        }),
      };
      break;
    case 'text_highlight':
      nextPayload = {
        text: extractedLines.join(' '),
        target_hint: '',
      };
      break;
    case 'writing_project':
      nextGrading = 'teacher_review';
      nextPayload = {
        prompt_hint: extractedLines.join(' '),
        placeholder: 'Write your response here...',
      };
      break;
    default:
      nextGrading = 'teacher_review';
      nextPayload = {
        questions: extractedLines.map((prompt, i) => ({
          id: String(i + 1),
          prompt: `${i + 1}. ${prompt}`,
        })),
      };
      break;
  }

  return {
    ...draft,
    untypedList: false,
    activity_type: nextType,
    grading_mode: nextGrading,
    payload: nextPayload,
    answer_key: null,
  };
}

/**
 * Bóc tách hàng loạt câu hỏi mở / tự luận / Discussion (`short_answer`) từ Markdown hoặc Text thuần.
 * Hỗ trợ: đánh số `1. / 1) / Q1:`, gạch đầu dòng `- / *`, gợi ý inline `Câu hỏi | Đáp án mẫu`,
 * dòng `Answer: / Sample: / Gợi ý:` ngay dưới mỗi câu, hoặc khối `Answers: / Possible answers:` ở cuối.
 */
export function parseBulkShortAnswerQuestions(rawText: string): Array<{
  id: string;
  prompt: string;
  sample_answer?: string;
}> {
  const lines = String(rawText ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^#{1,6}\s+/.test(l));

  if (lines.length === 0) return [];

  const answerBlockStartIdx = lines.findIndex((l) =>
    /^(?:answers?|possible\s+answers?|suggested\s+answers?|sample\s+answers?|key|đáp\s+án(?:\s+tham\s+khảo)?)\s*:/i.test(
      stripMarkdownFormatting(l)
    )
  );
  const questionLines =
    answerBlockStartIdx >= 0 ? lines.slice(0, answerBlockStartIdx) : lines;
  const answerLines =
    answerBlockStartIdx >= 0 ? lines.slice(answerBlockStartIdx + 1) : [];

  const trailingSampleMap: Record<string, string> = {};
  for (const ansLine of answerLines) {
    const numAnsM = ansLine.match(
      /^(?:\*\*|__)?\(?(?:Q(?:uestion)?\s*)?(\d{1,2})\)?(?:\*\*|__)?[.):\-]\s+(.+)$/i
    );
    if (numAnsM) {
      trailingSampleMap[numAnsM[1]] = stripMarkdownFormatting(numAnsM[2]).trim();
    }
  }

  const parsed: Array<{ id: string; numKey?: string; prompt: string; sample_answer?: string }> = [];
  for (const rawLine of questionLines) {
    const clean = stripMarkdownFormatting(rawLine).trim();
    if (!clean) continue;

    // Gắn gợi ý đáp án trực tiếp cho câu vừa bóc nếu bắt đầu bằng Answer: / Sample: / Gợi ý:
    const inlineSampleLineM = clean.match(
      /^(?:answer|sample(?:\s+answer)?|key|gợi\s+ý|đáp\s+án)\s*[:\-]\s*(.+)$/i
    );
    if (inlineSampleLineM && parsed.length > 0) {
      const last = parsed[parsed.length - 1];
      const noteText = inlineSampleLineM[1].trim();
      last.sample_answer = last.sample_answer
        ? `${last.sample_answer} ${noteText}`
        : noteText;
      continue;
    }

    let body = clean;
    let numKey: string | undefined;
    const numM = clean.match(
      /^(?:[-•*]\s+)?\(?(?:Q(?:uestion)?\s*)?(\d{1,2})\)?[.):\-]\s+(.+)$/i
    );
    if (numM) {
      numKey = numM[1];
      body = numM[2].trim();
    } else if (/^[-•*]\s+/.test(clean)) {
      body = clean.replace(/^[-•*]\s+/, '').trim();
    }

    let prompt = body;
    let sampleAnswer: string | undefined;
    const pipeIdx = body.indexOf('|');
    if (pipeIdx > 0) {
      prompt = body.slice(0, pipeIdx).trim();
      const rhs = body.slice(pipeIdx + 1).trim();
      if (rhs) sampleAnswer = rhs;
    }

    if (!prompt) continue;
    const seqIdx = parsed.length + 1;
    parsed.push({
      id: `q${seqIdx}`,
      ...(numKey ? { numKey } : {}),
      prompt,
      ...(sampleAnswer ? { sample_answer: sampleAnswer } : {}),
    });
  }

  return parsed.map((q, idx) => {
    const matchedTrailing =
      (q.numKey && trailingSampleMap[q.numKey]) ||
      trailingSampleMap[String(idx + 1)];
    const finalSample = q.sample_answer || matchedTrailing;
    return {
      id: q.id,
      prompt: q.prompt,
      ...(finalSample ? { sample_answer: finalSample } : {}),
    };
  });
}

export interface ParsedBulkTypedActivityResult {
  itemCount: number;
  keyedCount: number;
  payload: ReadingActivityPayload;
  answerKey: ReadingAnswerKey;
  gradingMode?: ReadingGradingMode;
  summaryLabel: string;
  exampleText?: string;
}

const LEADING_EXAMPLE_LINE_RE =
  /^(?:[-•*]\s+)?(?:\*{1,2}|_{1,2})?(?:(?:\(?0\)?[.):\-])|(?:e\.g\.|example(?:\s+sentence)?|ví\s+dụ(?:\s+mẫu)?)\s*[:\-])\s*(?:\*{1,2}|_{1,2})?\s*(.+)$/i;

function formatExampleCandidateText(raw: string): string {
  let body = raw.trim();
  const pipeIdx = body.indexOf('|');
  if (pipeIdx > 0) {
    const lhs = body.slice(0, pipeIdx).trim();
    const rhs = body.slice(pipeIdx + 1).trim();
    if (rhs) {
      if (/\{\{\d+\}\}|_{2,}|\.{4,}/.test(lhs)) {
        body = lhs.replace(/\{\{\d+\}\}|_{2,}|\.{4,}/, `*${rhs}*`);
      } else if (/^(?:true|false|t|f|đúng|sai)$/i.test(rhs)) {
        const tfLabel = /^(?:true|t|đúng)$/i.test(rhs) ? 'True' : 'False';
        body = `${lhs} (*${tfLabel}*)`;
      } else {
        body = `${lhs} → *${rhs}*`;
      }
    }
  } else {
    body = body
      .replace(/\s*(?:\(\s*(?:t|true|đúng)\s*\)|\[\s*(?:t|true|✓)\s*\])\s*$/i, ' (*True*)')
      .replace(/\s*(?:\(\s*(?:f|false|sai)\s*\)|\[\s*(?:f|false)\s*\])\s*$/i, ' (*False*)');
  }
  return body
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    .replace(/__([^_]+?)__/g, '*$1*')
    .replace(/<u>(.*?)<\/u>/gi, '*$1*')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

/**
 * Tách câu ví dụ mẫu (`0. ...`, `0) ...`, `(0) ...`, `Example: ...`, `Ví dụ: ...`)
 * ra khỏi danh sách câu chấm điểm để Câu 0 không bị biến thành câu hỏi #1.
 */
function extractLeadingExampleSentence(
  lines: string[],
  options?: { allowImplicitBeforeQuestionOne?: boolean }
): { exampleText?: string; remainingLines: string[] } {
  if (lines.length === 0) return { remainingLines: lines };

  const collectedExamples: string[] = [];
  const remainingLines: string[] = [];
  let passedFirstQuestion = false;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;

    if (!passedFirstQuestion) {
      const m = trimmed.match(LEADING_EXAMPLE_LINE_RE);
      if (m) {
        const formatted = formatExampleCandidateText(m[1]);
        if (formatted) collectedExamples.push(formatted);
        continue;
      }
    }

    if (/^(?:[-•*]\s+)?(?:\[\s*[x✓✔\s]?\s*\]|[□☐☑✅])?\s*\(?1\)?[.):\-]\s+/i.test(trimmed)) {
      passedFirstQuestion = true;
    }
    remainingLines.push(lines[i]);
  }

  if (collectedExamples.length > 0) {
    return {
      exampleText: collectedExamples.join(' ').trim(),
      remainingLines,
    };
  }

  if (options?.allowImplicitBeforeQuestionOne) {
    const firstNumIdx = lines.findIndex((l) => /^1[.)]\s+/.test(l.trim()));
    if (
      firstNumIdx > 0 &&
      !/\{\{\d+\}\}|_{3,}/.test(lines[0]) &&
      !/^(?:complete|choose|fill|match|read|answer|put|circle|underline|replace|write|check|use|look)\b/i.test(
        lines[0].trim()
      )
    ) {
      return {
        exampleText: formatExampleCandidateText(lines.slice(0, firstNumIdx).join(' ')),
        remainingLines: lines.slice(firstNumIdx),
      };
    }
  }

  return { remainingLines: lines };
}

function splitLeadingHeadingAndTrailingAnswers(rawText: string): {
  bodyLines: string[];
  trailingMap: Record<string, string>;
  trailingList: string[];
} {
  const rawLines = String(rawText ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^#{1,6}\s+/.test(l));

  const ansIdx = rawLines.findIndex((l) =>
    /^(?:answers?|answer\s+key|possible\s+answers?|suggested\s+answers?|correct\s+order|order|key|đáp\s+án(?:\s+tham\s+khảo)?)\s*:/i.test(
      stripMarkdownFormatting(l)
    )
  );
  const bodyLines = ansIdx >= 0 ? rawLines.slice(0, ansIdx) : rawLines;
  const trailingRaw = ansIdx >= 0 ? rawLines.slice(ansIdx) : [];

  const trailingMap: Record<string, string> = {};
  const trailingList: string[] = [];

  if (trailingRaw.length > 0) {
    const afterColon = trailingRaw[0].replace(/^[^:]+:\s*/, '').trim();
    const allAnsChunks = [
      ...(afterColon ? [afterColon] : []),
      ...trailingRaw.slice(1),
    ];
    for (const chunk of allAnsChunks) {
      const cleanChunk = stripMarkdownFormatting(chunk).trim();
      if (!cleanChunk) continue;
      // Pairs like "1 T, 2 F" or "1. True" or "1 b; 2 a" or "1: castle"
      let matchedPair = false;
      const pairRe = /(\d{1,2})\s*[.):\-=\s]\s*([^,;|]+?)(?=(?:\s*[,;|]\s*\d{1,2}\b|$))/gi;
      const commaParts = cleanChunk.split(/[;|]+/).flatMap((p) => p.split(/,(?=\s*\d{1,2}\b)/));
      for (const part of commaParts) {
        const pm = part.trim().match(/^(\d{1,2})\s*(?:[.):\-=]\s*|\s+)([A-Za-z0-9'’"\-\s]+)$/);
        if (pm) {
          trailingMap[pm[1]] = pm[2].trim();
          matchedPair = true;
        }
      }
      void pairRe;
      if (!matchedPair) {
        cleanChunk
          .split(/[,;\s]+/)
          .map((t) => t.trim())
          .filter(Boolean)
          .forEach((tok) => trailingList.push(tok));
      }
    }
  }

  return { bodyLines, trailingMap, trailingList };
}

/**
 * Bộ phân tích hàng loạt thống nhất từ Markdown / Text thuần cho MỌI dạng bài Đọc mở rộng:
 * `multiple_choice`, `short_answer`, `true_false`, `multi_select`, `fill_word_bank`, `matching`, `ordering`, `inline_choice`.
 */
export function parseBulkTypedActivityContent(
  activityType: ReadingActivityType,
  rawText: string,
  instructionHint = ''
): ParsedBulkTypedActivityResult | null {
  const directive = activityType === 'true_false' ? resolveExplicitTypeDirective(rawText.split(/\r?\n/)) : null;
  const raw = (directive?.explicitType === 'true_false' ? directive.cleanedLines.join('\n') : rawText).trim();
  if (!raw) return null;

  const preExample = extractLeadingExampleSentence(
    raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
  );
  const attachExample = <T extends ReadingActivityPayload>(p: T): T =>
    preExample.exampleText ? { ...p, example_text: preExample.exampleText } : p;

  if (activityType === 'multiple_choice') {
    const mcLines = preExample.exampleText ? preExample.remainingLines : raw.split(/\r?\n/);
    const parsed = extractMultipleChoiceQuestions(mcLines);
    if (!parsed || parsed.items.length === 0) return null;
    const keyObj = parsed.answerKey;
    return {
      itemCount: parsed.items.length,
      keyedCount: Object.keys(keyObj).length,
      payload: attachExample({ items: parsed.items } satisfies MultipleChoicePayload),
      answerKey: Object.keys(keyObj).length > 0 ? keyObj : {},
      gradingMode: 'auto',
      ...(preExample.exampleText ? { exampleText: preExample.exampleText } : {}),
      summaryLabel: `${parsed.items.length} câu Trắc nghiệm`,
    };
  }

  if (activityType === 'short_answer') {
    const saInput = preExample.exampleText
      ? preExample.remainingLines.join('\n')
      : raw;
    const parsedQs = parseBulkShortAnswerQuestions(saInput);
    if (parsedQs.length === 0) return null;
    return {
      itemCount: parsedQs.length,
      keyedCount: parsedQs.filter((q) => Boolean(q.sample_answer)).length,
      payload: attachExample({ questions: parsedQs } satisfies ShortAnswerPayload),
      answerKey: null,
      ...(preExample.exampleText ? { exampleText: preExample.exampleText } : {}),
      summaryLabel: `${parsedQs.length} câu hỏi mở`,
    };
  }

  const { bodyLines: rawBodyLines, trailingMap, trailingList } =
    splitLeadingHeadingAndTrailingAnswers(raw);
  const bodyExtracted = extractLeadingExampleSentence(rawBodyLines);
  const bodyLines = bodyExtracted.remainingLines;
  const leadingExample = bodyExtracted.exampleText ?? preExample.exampleText;
  if (bodyLines.length === 0) return null;
  const attachBodyExample = <T extends ReadingActivityPayload>(p: T): T =>
    leadingExample && !(p as ReadingActivityPayload).example_text
      ? { ...p, example_text: leadingExample }
      : p;

  if (activityType === 'true_false') {
    const items: Array<{ id: string; text: string }> = [];
    const ansMap: Record<string, boolean> = {};

    bodyLines.forEach((line, idx) => {
      let clean = stripMarkdownFormatting(line).trim();
      const numM = clean.match(/^(?:[-•*]\s+)?\(?(\d{1,2})\)?[.):\-]\s+(.+)$/);
      const numKey = numM ? numM[1] : String(idx + 1);
      clean = (numM ? numM[2] : clean.replace(/^[-•*]\s+/, '')).trim();
      if (!clean) return;

      let tfVal: boolean | undefined;
      const inlinePipeM = clean.match(/^(.+?)\s*\|\s*(true|false|t|f|đúng|sai)\s*$/i);
      if (inlinePipeM) {
        clean = inlinePipeM[1].trim();
        tfVal = /^(?:true|t|đúng)$/i.test(inlinePipeM[2]);
      } else {
        const inlineTagM = clean.match(
          /^(.+?)\s*(?:\(\s*(true|false|t|f)\s*\)|\[\s*(true|false|t|f|✓|x)\s*\]|\s+-\s*(true|false|t|f))\s*$/i
        );
        if (inlineTagM) {
          clean = inlineTagM[1].trim();
          const tok = (
            inlineTagM[2] ??
            inlineTagM[3] ??
            inlineTagM[4] ??
            ''
          ).toLowerCase();
          tfVal = tok === 'true' || tok === 't' || tok === '✓' || tok === 'x';
        }
      }

      if (tfVal === undefined && trailingMap[numKey]) {
        const t = trailingMap[numKey].toLowerCase();
        if (/^(?:true|t|đúng)$/.test(t)) tfVal = true;
        else if (/^(?:false|f|sai)$/.test(t)) tfVal = false;
      }

      const id = String(items.length + 1);
      items.push({ id, text: clean });
      if (tfVal !== undefined) ansMap[id] = tfVal;
    });

    if (items.length === 0) return null;
    return {
      itemCount: items.length,
      keyedCount: Object.keys(ansMap).length,
      payload: attachBodyExample({ items, ...(directive?.correction !== undefined ? { require_false_reason: directive.correction } : {}) } satisfies TrueFalsePayload),
      answerKey: ansMap,
      gradingMode: 'auto',
      ...(leadingExample ? { exampleText: leadingExample } : {}),
      summaryLabel: `${items.length} câu True / False`,
    };
  }

  if (activityType === 'multi_select') {
    const items: Array<{ id: string; text: string; correction?: string; evidence?: string }> = [];
    const correctIds: string[] = [];
    const trailingSet = new Set(trailingList.map((t) => t.replace(/[^\d]/g, '')).filter(Boolean));

    bodyLines.forEach((line, idx) => {
      let s = line.trim();
      let isChecked = false;
      if (/^\[\s*(?:x|✓|✔)\s*\]/i.test(s) || /^[☑✅]/.test(s)) {
        isChecked = true;
      }
      s = s
        .replace(/^(?:[-•*]\s+)?(?:\[\s*[x✓✔\s]?\s*\]|[□☐☑✅])\s*/iu, '')
        .trim();
      if (/\[\s*(?:x|✓|✔)\s*\]|\(\s*(?:✓|✔|true|đúng)\s*\)$/i.test(s)) {
        isChecked = true;
        s = s.replace(/\s*(?:\[\s*(?:x|✓|✔)\s*\]|\(\s*(?:✓|✔|true|đúng)\s*\))$/i, '').trim();
      }
      const clean = stripMarkdownFormatting(s).trim();
      if (!clean) return;

      const numM = clean.match(/^(?:[-•*]\s+)?\(?(\d{1,2})\)?[.):\-]\s+(.+)$/);
      const numKey = numM ? numM[1] : String(idx + 1);
      const body = (numM ? numM[2] : clean.replace(/^[-•*]\s+/, '')).trim();
      const parts = body.split('|').map((p) => p.trim());
      const text = parts[0];
      if (!text) return;

      const id = String(items.length + 1);
      items.push({
        id,
        text,
        ...(parts[1] ? { correction: parts[1] } : {}),
        ...(parts[2] ? { evidence: parts[2] } : {}),
      });
      if (isChecked || trailingSet.has(numKey) || trailingMap[numKey]) {
        correctIds.push(id);
      }
    });

    if (items.length === 0) return null;
    return {
      itemCount: items.length,
      keyedCount: correctIds.length,
      payload: attachBodyExample({
        max_select: correctIds.length > 0 ? correctIds.length : Math.min(2, items.length),
        require_missed_evidence: true,
        items,
      } satisfies MultiSelectPayload),
      answerKey: correctIds,
      gradingMode: 'auto',
      ...(leadingExample ? { exampleText: leadingExample } : {}),
      summaryLabel: `${items.length} lựa chọn`,
    };
  }

  if (activityType === 'matching') {
    // Support both "1. outlaw | a criminal" AND two separate columns (1..N + a..f)
    const pipePairs: Array<{ left: string; right: string }> = [];
    for (const line of bodyLines) {
      const clean = stripMarkdownFormatting(line).trim();
      const m = clean.match(/^(?:\d{1,2}[.)]\s+)?(.+?)\s*(?:\||=|\s+-\s+|→)\s*(.+)$/);
      if (m) {
        pipePairs.push({
          left: m[1].replace(/^\d{1,2}[.)]\s*/, '').trim(),
          right: m[2].replace(/^[a-zA-Z][.)]\s*/, '').trim(),
        });
      }
    }

    if (pipePairs.length >= 1 && pipePairs.length >= Math.floor(bodyLines.length / 2)) {
      const left_items = pipePairs.map((p, idx) => ({
        id: String(idx + 1),
        text: p.left,
      }));
      const right_items = pipePairs.map((p, idx) => ({
        id: idx < 26 ? String.fromCharCode(97 + idx) : `r${idx + 1}`,
        text: p.right,
      }));
      const ansObj: Record<string, string> = {};
      left_items.forEach((l, idx) => {
        ansObj[l.id] = right_items[idx].id;
      });
      return {
        itemCount: left_items.length,
        keyedCount: left_items.length,
        payload: attachBodyExample({ left_items, right_items } satisfies MatchingPayload),
        answerKey: ansObj,
        gradingMode: 'auto',
        ...(leadingExample ? { exampleText: leadingExample } : {}),
        summaryLabel: `${left_items.length} cặp nối`,
      };
    }

    const extracted = extractMatchingPairsFromLines(bodyLines, instructionHint);
    let left_items: Array<{ id: string; text: string }> = extracted?.leftItems ?? [];
    let right_items: Array<{ id: string; text: string }> = extracted?.rightItems ?? [];

    if (left_items.length === 0 || right_items.length === 0) {
      left_items = [];
      right_items = [];
      for (const line of bodyLines) {
        const clean = stripMarkdownFormatting(line).trim();
        const numM = clean.match(/^(\d{1,2})[.):]?\s+(.+)$/);
        if (numM) {
          left_items.push({ id: numM[1], text: numM[2].trim() });
          continue;
        }
        const letM = clean.match(/^([a-zA-Z])[.):]?\s+(.+)$/);
        if (letM) {
          right_items.push({ id: letM[1].toLowerCase(), text: letM[2].trim() });
        }
      }
    }

    if (left_items.length > 0 && right_items.length > 0) {
      const ansObj: Record<string, string> = {};
      for (const [rawKey, rawVal] of Object.entries(trailingMap)) {
        const lId = resolveLeftItemId(rawKey, left_items);
        if (!left_items.some((l) => l.id === lId)) continue;
        const rId = resolveRightItemId(rawVal, right_items);
        if (right_items.some((r) => r.id === rId)) {
          ansObj[lId] = rId;
        }
      }
      for (const l of left_items) {
        if (ansObj[l.id]) continue;
        const mapped = trailingMap[l.id] ?? trailingMap[normalizeMatchingToken(l.id)];
        if (mapped) {
          const rId = resolveRightItemId(mapped, right_items);
          if (right_items.some((r) => r.id === rId)) {
            ansObj[l.id] = rId;
          }
        }
      }
      return {
        itemCount: left_items.length,
        keyedCount: Object.keys(ansObj).length,
        payload: attachBodyExample({ left_items, right_items } satisfies MatchingPayload),
        answerKey: ansObj,
        gradingMode: 'auto',
        ...(leadingExample ? { exampleText: leadingExample } : {}),
        summaryLabel: `${left_items.length} trái / ${right_items.length} phải`,
      };
    }
    return null;
  }

  if (activityType === 'ordering') {
    const items: Array<{ id: string; label?: string; text: string }> = [];
    bodyLines.forEach((line, idx) => {
      const clean = stripMarkdownFormatting(line).trim();
      const letM = clean.match(/^([a-zA-Z])[.)]\s+(.+)$/);
      const numM = clean.match(/^(\d{1,2})[.)]\s+(.+)$/);
      const fallbackId = idx < 26 ? String.fromCharCode(97 + idx) : String(idx + 1);
      if (letM) {
        const id = letM[1].toLowerCase();
        items.push({ id, label: id, text: letM[2].trim() });
      } else if (numM) {
        items.push({ id: fallbackId, label: fallbackId, text: numM[2].trim() });
      } else if (clean.replace(/^[-•*]\s+/, '').trim()) {
        items.push({
          id: fallbackId,
          label: fallbackId,
          text: clean.replace(/^[-•*]\s+/, '').trim(),
        });
      }
    });
    if (items.length === 0) return null;

    let orderArr: string[] = items.map((i) => i.id);
    if (trailingList.length >= 2) {
      const mapped = trailingList
        .map((tok) => tok.toLowerCase())
        .filter((tok) => items.some((i) => i.id === tok));
      if (mapped.length > 0) orderArr = mapped;
    } else if (Object.keys(trailingMap).length >= 2) {
      const sorted = Object.entries(trailingMap)
        .sort((a, b) => Number(a[0]) - Number(b[0]))
        .map(([, v]) => v.trim().toLowerCase())
        .filter((tok) => items.some((i) => i.id === tok));
      if (sorted.length > 0) orderArr = sorted;
    }

    return {
      itemCount: items.length,
      keyedCount: orderArr.length,
      payload: attachBodyExample({ items } satisfies OrderingPayload),
      answerKey: orderArr,
      gradingMode: 'auto',
      ...(leadingExample ? { exampleText: leadingExample } : {}),
      summaryLabel: `${items.length} mục sắp xếp`,
    };
  }

  if (activityType === 'inline_choice') {
    const items: Array<{ id: string; template: string; options: [string, string] }> = [];
    const ansObj: Record<string, string> = {};

    bodyLines.forEach((line, idx) => {
      let clean = stripMarkdownFormatting(line).trim();
      const numM = clean.match(/^(?:[-•*]\s+)?(\d{1,2})[.):]\s+(.+)$/);
      const numKey = numM ? numM[1] : String(idx + 1);
      clean = (numM ? numM[2] : clean.replace(/^[-•*]\s+/, '')).trim();
      if (!clean) return;

      let explicitAns = trailingMap[numKey]?.trim();
      const trailingPipeAnsM = clean.match(
        /^(.+\}\}.*?)\s+\|\s+([^|]+)$|^([^{}]+?)\s+\|\s+([^|]+)$/
      );
      if (trailingPipeAnsM) {
        clean = (trailingPipeAnsM[1] ?? trailingPipeAnsM[3] ?? '').trim();
        const rhs = (trailingPipeAnsM[2] ?? trailingPipeAnsM[4] ?? '').trim();
        if (rhs) explicitAns = rhs;
      }

      let template = clean;
      let options: [string, string] | null = null;
      const braceM = clean.match(/\{\{([^|{}]+)\|([^|{}]+)\}\}/);
      if (braceM) {
        options = [braceM[1].trim(), braceM[2].trim()];
      } else {
        const slashM = clean.match(/\b([a-zA-Z0-9'-]+(?:\s+[a-zA-Z0-9'-]+)?)\s*\/\s*([a-zA-Z0-9'-]+(?:\s+[a-zA-Z0-9'-]+)?)/);
        if (slashM) {
          options = [slashM[1].trim(), slashM[2].trim()];
          template = clean.replace(slashM[0], `{{${options[0]}|${options[1]}}}`);
        }
      }
      if (!options) return;

      const id = String(items.length + 1);
      items.push({ id, template, options });
      if (explicitAns) {
        const matched = options.find((o) => o.toLowerCase() === explicitAns!.toLowerCase());
        ansObj[id] = matched ?? explicitAns;
      }
    });

    if (items.length === 0) return null;
    return {
      itemCount: items.length,
      keyedCount: Object.keys(ansObj).length,
      payload: attachBodyExample({ items } satisfies InlineChoicePayload),
      answerKey: ansObj,
      gradingMode: 'auto',
      ...(leadingExample ? { exampleText: leadingExample } : {}),
      summaryLabel: `${items.length} câu chọn từ trong câu`,
    };
  }

  if (activityType === 'fill_word_bank') {
    const header = instructionHint.trim() || 'Complete the sentences with the words.';
    const inputForBook = bodyLines.join('\n');
    const parsedBook = parseReadingBulkInput(
      `## Check\n${header}\n${inputForBook}`,
      { fallbackTitle: 'Check' }
    );
    const firstAct = parsedBook.sections[0]?.activities[0];
    if (!firstAct || firstAct.activity_type !== 'fill_word_bank') {
      // Fallback line-by-line sentence list
      let fallbackBank: string[] = [];
      let sentenceLines = [...bodyLines];
      if (sentenceLines.length > 1) {
        const topBank = parseWordBankLine(sentenceLines[0]);
        if (topBank && topBank.length >= 2) {
          fallbackBank = topBank;
          sentenceLines = sentenceLines.slice(1);
        }
      }
      const ansObj: Record<string, string> = {};
      const items: Array<{ id: string; text: string }> = [];
      for (const line of sentenceLines) {
        const clean = stripMarkdownFormatting(line).trim();
        const numM = clean.match(/^(\d{1,2})[.):]\s+(.+)$/);
        if (numM && numM[1] === '0') continue;
        const numKey = numM ? numM[1] : String(items.length + 1);
        const body = (numM ? numM[2] : clean).trim();
        const [textPart, keyPart] = body.split('|').map((x) => x.trim());
        if (!textPart) continue;
        const id = String(items.length + 1);
        const ans = keyPart || trailingMap[numKey];
        if (ans) ansObj[id] = ans;
        items.push({ id, text: textPart });
      }
      if (items.length === 0) return null;
      return {
        itemCount: items.length,
        keyedCount: Object.keys(ansObj).length,
        payload: attachBodyExample({
          variant: 'sentence_list',
          reusable: fallbackBank.length > 0 && items.length > fallbackBank.length,
          word_bank: fallbackBank,
          items,
        } satisfies FillWordBankPayload),
        answerKey: ansObj,
        gradingMode: 'auto',
        ...(leadingExample ? { exampleText: leadingExample } : {}),
        summaryLabel: `${items.length} câu điền từ`,
      };
    }

    const fbRaw = firstAct.payload as FillWordBankPayload;
    const ansObj: Record<string, string> =
      firstAct.answer_key && !Array.isArray(firstAct.answer_key)
        ? { ...(firstAct.answer_key as Record<string, string>) }
        : {};
    const cleanedItems =
      fbRaw.variant !== 'cloze_passage' && Array.isArray(fbRaw.items)
        ? fbRaw.items.map((item) => {
            const pipeIdx = item.text.indexOf('|');
            if (pipeIdx <= 0) return item;
            const textPart = item.text.slice(0, pipeIdx).trim();
            const keyPart = item.text.slice(pipeIdx + 1).trim();
            if (keyPart && !ansObj[item.id]) ansObj[item.id] = keyPart;
            return { ...item, text: textPart };
          })
        : fbRaw.items;
    const fb = attachBodyExample({
      ...fbRaw,
      ...(cleanedItems ? { items: cleanedItems } : {}),
    });
    const finalExample = fb.example_text ?? leadingExample;
    for (const [k, v] of Object.entries(trailingMap)) {
      if (k !== '0' && v) ansObj[k] = v;
    }
    const itemCount =
      fb.variant === 'cloze_passage'
        ? fb.blank_ids?.length ?? 0
        : fb.items?.length ?? 0;

    return {
      itemCount,
      keyedCount: Object.keys(ansObj).length,
      payload: fb,
      answerKey: ansObj,
      gradingMode: 'auto',
      ...(finalExample ? { exampleText: finalExample } : {}),
      summaryLabel:
        fb.variant === 'cloze_passage'
          ? `Đoạn văn ${itemCount} chỗ trống`
          : `${itemCount} câu điền từ`,
    };
  }

  return null;
}

/**
 * Hợp nhất dữ liệu vừa nhập hàng loạt vào payload/answerKey hiện tại (`replace` hoặc `append`),
 * giữ lại thông tin phụ trợ như `reading_box`, `audio_url`, `passage`.
 */
export function mergeBulkTypedActivityContent(params: {
  activityType: ReadingActivityType;
  currentPayload: ReadingActivityPayload;
  currentAnswerKey: ReadingAnswerKey;
  parsed: ParsedBulkTypedActivityResult;
  mode: 'replace' | 'append';
}): {
  payload: ReadingActivityPayload;
  answerKey: ReadingAnswerKey;
} {
  const { activityType, currentPayload, currentAnswerKey, parsed, mode } = params;
  const audioFields = {
    ...(currentPayload?.audio_url ? { audio_url: currentPayload.audio_url } : {}),
    ...(currentPayload?.audio_label ? { audio_label: currentPayload.audio_label } : {}),
  };
  const nextExample = (parsed.payload?.example_text ?? parsed.exampleText ?? '').trim();
  const curExample = (currentPayload?.example_text ?? '').trim();
  const replaceExampleFields = nextExample
    ? { example_text: nextExample }
    : curExample
      ? { example_text: curExample }
      : {};
  const appendExampleFields = curExample
    ? { example_text: curExample }
    : nextExample
      ? { example_text: nextExample }
      : {};

  if (mode === 'replace') {
    if (activityType === 'short_answer') {
      const curSa = (currentPayload as ShortAnswerPayload) ?? {};
      const nextSa = parsed.payload as ShortAnswerPayload;
      return {
        payload: {
          ...curSa,
          ...audioFields,
          ...replaceExampleFields,
          questions: nextSa.questions,
        },
        answerKey: null,
      };
    }
    if (activityType === 'multi_select') {
      const curMs = (currentPayload as MultiSelectPayload) ?? {};
      const nextMs = parsed.payload as MultiSelectPayload;
      return {
        payload: {
          ...nextMs,
          ...audioFields,
          ...replaceExampleFields,
          ...(curMs.passage?.trim() ? { passage: curMs.passage } : {}),
        },
        answerKey: parsed.answerKey,
      };
    }
    return {
      payload: {
        ...(activityType === 'true_false' ? currentPayload : {}),
        ...parsed.payload,
        ...audioFields,
        ...replaceExampleFields,
      } as ReadingActivityPayload,
      answerKey: parsed.answerKey,
    };
  }

  // Append mode
  if (activityType === 'multiple_choice') {
    const curItems = ((currentPayload as MultipleChoicePayload)?.items ?? []).filter(
      (x) => x.prompt.trim() || x.options.some((o) => o.text.trim())
    );
    const nextItems = (parsed.payload as MultipleChoicePayload).items ?? [];
    const curKey =
      currentAnswerKey && !Array.isArray(currentAnswerKey)
        ? { ...(currentAnswerKey as Record<string, string>) }
        : {};
    const parsedKey = (parsed.answerKey as Record<string, string>) ?? {};
    const appended = nextItems.map((it, idx) => {
      const id = String(curItems.length + idx + 1);
      if (parsedKey[it.id]) curKey[id] = parsedKey[it.id];
      return { ...it, id };
    });
    return {
      payload: { ...currentPayload, ...appendExampleFields, items: [...curItems, ...appended] },
      answerKey: curKey,
    };
  }

  if (activityType === 'short_answer') {
    const curSa = (currentPayload as ShortAnswerPayload) ?? {};
    const curQs = (curSa.questions ?? []).filter((q) => q.prompt.trim());
    const nextQs = (parsed.payload as ShortAnswerPayload).questions ?? [];
    const appended = nextQs.map((q, idx) => ({
      ...q,
      id: `q${curQs.length + idx + 1}`,
    }));
    return {
      payload: { ...curSa, ...audioFields, ...appendExampleFields, questions: [...curQs, ...appended] },
      answerKey: null,
    };
  }

  if (activityType === 'true_false') {
    const curItems = ((currentPayload as TrueFalsePayload)?.items ?? []).filter((x) =>
      x.text.trim()
    );
    const nextItems = (parsed.payload as TrueFalsePayload).items ?? [];
    const curKey =
      currentAnswerKey && !Array.isArray(currentAnswerKey)
        ? { ...(currentAnswerKey as Record<string, boolean>) }
        : {};
    const parsedKey = (parsed.answerKey as Record<string, boolean>) ?? {};
    const appended = nextItems.map((it, idx) => {
      const id = String(curItems.length + idx + 1);
      if (parsedKey[it.id] !== undefined) curKey[id] = parsedKey[it.id];
      return { ...it, id };
    });
    return {
      payload: { ...currentPayload, ...parsed.payload, ...appendExampleFields, items: [...curItems, ...appended] } as TrueFalsePayload,
      answerKey: curKey,
    };
  }

  if (activityType === 'multi_select') {
    const curMs = (currentPayload as MultiSelectPayload) ?? {};
    const curItems = (curMs.items ?? []).filter((x) => x.text.trim());
    const nextItems = (parsed.payload as MultiSelectPayload).items ?? [];
    const curArr = Array.isArray(currentAnswerKey)
      ? currentAnswerKey.map((x) => String(x))
      : [];
    const nextArr = Array.isArray(parsed.answerKey)
      ? parsed.answerKey.map((x) => String(x))
      : [];
    const appended = nextItems.map((it, idx) => {
      const id = String(curItems.length + idx + 1);
      if (nextArr.includes(it.id)) curArr.push(id);
      return { ...it, id };
    });
    return {
      payload: { ...curMs, ...audioFields, ...appendExampleFields, items: [...curItems, ...appended] },
      answerKey: Array.from(new Set(curArr)),
    };
  }

  if (activityType === 'ordering') {
    const curItems = ((currentPayload as OrderingPayload)?.items ?? []).filter((x) =>
      x.text.trim()
    );
    const nextItems = (parsed.payload as OrderingPayload).items ?? [];
    const curOrder = Array.isArray(currentAnswerKey)
      ? currentAnswerKey.map((x) => String(x))
      : curItems.map((i) => i.id);
    const appended = nextItems.map((it, idx) => {
      const nextIndex = curItems.length + idx;
      const nextId =
        nextIndex < 26 ? String.fromCharCode(97 + nextIndex) : String(nextIndex + 1);
      curOrder.push(nextId);
      return { ...it, id: nextId, label: nextId };
    });
    return {
      payload: { ...currentPayload, ...appendExampleFields, items: [...curItems, ...appended] },
      answerKey: curOrder,
    };
  }

  if (activityType === 'inline_choice') {
    const curItems = ((currentPayload as InlineChoicePayload)?.items ?? []).filter(
      (x) => x.template.trim()
    );
    const nextItems = (parsed.payload as InlineChoicePayload).items ?? [];
    const curKey =
      currentAnswerKey && !Array.isArray(currentAnswerKey)
        ? { ...(currentAnswerKey as Record<string, string>) }
        : {};
    const parsedKey = (parsed.answerKey as Record<string, string>) ?? {};
    const appended = nextItems.map((it, idx) => {
      const id = String(curItems.length + idx + 1);
      if (parsedKey[it.id]) curKey[id] = parsedKey[it.id];
      return { ...it, id };
    });
    return {
      payload: { ...audioFields, ...appendExampleFields, items: [...curItems, ...appended] },
      answerKey: curKey,
    };
  }

  if (activityType === 'fill_word_bank') {
    const curFb = (currentPayload as FillWordBankPayload) ?? {
      variant: 'sentence_list',
      reusable: false,
      word_bank: [],
      items: [],
    };
    const nextFb = parsed.payload as FillWordBankPayload;
    if (curFb.variant !== 'cloze_passage' && nextFb.variant !== 'cloze_passage') {
      const curItems = (curFb.items ?? []).filter((x) => x.text.trim());
      const nextItems = nextFb.items ?? [];
      const curKey =
        currentAnswerKey && !Array.isArray(currentAnswerKey)
          ? { ...(currentAnswerKey as Record<string, string>) }
          : {};
      const parsedKey = (parsed.answerKey as Record<string, string>) ?? {};
      const appended = nextItems.map((it, idx) => {
        const id = String(curItems.length + idx + 1);
        if (parsedKey[it.id]) curKey[id] = parsedKey[it.id];
        return { ...it, id };
      });
      const mergedBank = Array.from(
        new Set([...(curFb.word_bank ?? []), ...(nextFb.word_bank ?? [])])
      );
      return {
        payload: {
          ...curFb,
          ...audioFields,
          ...appendExampleFields,
          word_bank: mergedBank,
          items: [...curItems, ...appended],
        },
        answerKey: curKey,
      };
    }
  }

  // Fallback for replace-only variants (matching/cloze_passage)
  return {
    payload: { ...parsed.payload, ...audioFields, ...replaceExampleFields } as ReadingActivityPayload,
    answerKey: parsed.answerKey,
  };
}

export const SAMPLE_READING_MARKDOWN = `# Ellis Island

## Think Ahead
1 Read the back cover and check ($\\checkmark$) the true sentences.
1. Rosalia moves to America. [✓]
2. Rosalia was born in 1910. [ ]
3. Rosalia travels across the Atlantic on a ship. [✓]

## CHAPTER 1 Are the sentences true or false?
1. Rosalia is looking in the boxes because she moved to a new apartment. (T)
2. Rosalia often looks at her old red sketchbook. (F)

## CHAPTER 2 Complete the sentences with the correct words.
*1908* *in winter* *three weeks*
1. The ship from Sicily to New York took about _________.
2. People in Sicily were poorer after the earthquake of _________.
3. Traveling across the Atlantic was more dangerous _________.

## CHAPTER 7 Choose the correct words.
1. Rosalia's family traveled in *first-class / steerage* cabins.
2. The ferry took them to Ellis Island / Manhattan Island.`;

export const SAMPLE_READING_JSON = JSON.stringify(
  {
    title: 'Sample Graded Reader',
    level: 'Graded Reader • A2 / B1',
    description: 'Bộ bài tập đọc hiểu mẫu nhập từ JSON.',
    sections: [
      {
        category: 'chapter_check',
        title: 'Chapter 1',
        activities: [
          {
            title: 'Chapter 1 Check',
            instruction: 'Are the sentences true or false?',
            activity_type: 'true_false',
            grading_mode: 'auto',
            payload: {
              items: [
                { id: '1', text: 'The main character lives in New York.' },
                { id: '2', text: 'She traveled by train.' },
              ],
            },
            answer_key: { '1': true, '2': false },
          },
        ],
      },
    ],
  },
  null,
  2
);
