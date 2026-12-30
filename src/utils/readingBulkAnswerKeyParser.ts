import type {
  FillWordBankPayload,
  InlineChoicePayload,
  MatchingPayload,
  MultipleChoicePayload,
  MultiSelectPayload,
  OrderingPayload,
  ReadingActivityPayload,
  ReadingActivityRecord,
  ReadingActivityType,
  ReadingAnswerKey,
  ReadingPossibleAnswerItem,
  ReadingPossibleAnswersRef,
  ReadingSectionCategory,
  ReadingSectionRecord,
  ShortAnswerPayload,
  TextHighlightPayload,
  TrueFalsePayload,
} from '../types/reading';
import { tokenizeHighlightPassage } from './readingEngine';
import { buildReadingWordSearchPayload } from './readingWordSearchHelper';

export type ParsedAnswerKeyPattern =
  | 'manual_open'
  | 'multiple_choice'
  | 'true_false'
  | 'multi_select'
  | 'ordering'
  | 'matching'
  | 'fill_or_choice';

export interface ParsedAnswerKeyItem {
  number: string;
  value: string | boolean;
  rawLine: string;
  explanation?: string;
}

export interface ParsedAnswerKeyBlock {
  id: string;
  bookHeading: string | null;
  sectionGroupTitle: string;
  sectionCategory: ReadingSectionCategory;
  title: string;
  instruction: string;
  activityType: ReadingActivityType;
  detectedPattern: ParsedAnswerKeyPattern;
  gradingMode: 'auto' | 'manual';
  items: ParsedAnswerKeyItem[];
  selectedNumbers?: number[];
  candidateAutoAnswerKey?: ReadingAnswerKey;
  possibleAnswers?: ReadingPossibleAnswersRef | null;
  teacherReference?: string | null;
  answerKey: ReadingAnswerKey;
  itemExplanations: Record<string, string>;
  requiresCorrection?: boolean;
  rawText: string;
  warnings: string[];
}

export interface ParsedBulkReadingAnswerKeyResult {
  bookTitle: string | null;
  blocks: ParsedAnswerKeyBlock[];
  globalWarnings: string[];
}

export interface ReadingAnswerKeyPreviewMatch {
  block: ParsedAnswerKeyBlock;
  matchedSection: ReadingSectionRecord | null;
  matchedActivity: ReadingActivityRecord | null;
  matchScore: number;
  matchReason: string;
  action: 'update_existing' | 'scaffold_new' | 'skip';
  effectiveGradingMode: 'auto' | 'manual';
  mappedAnswerKey: ReadingAnswerKey;
  scaffoldPayload: ReadingActivityPayload;
  scaffoldActivityType: ReadingActivityType;
}

export const SAMPLE_READING_ANSWER_KEY = `# BEYOND THE STORY

**READ & RESEARCH** Read ‘Beyond the Story’ and research the answers to these questions.
Students’ own answers

## ACTIVITIES

**Think Ahead**

**1 Read the back cover of the book. How much do you know about the story? Check the true sentences.**
Students’ own answers
(The true sentences are 1, 3, and 4.)

**2 Imagine it is the year 1910 and you are moving to the USA from another country. Answer the questions.**
Students’ own answers.

**3 RESEARCH Find answers to these questions about Ellis Island.**
Students’ own answers
Possible answers:
1 It is in Upper New York Bay, near Manhattan Island.
2 It is famous because it was where many immigrants first came to the USA.
3 You can see the Ellis Island National Museum of Immigration.

## Chapter Check

**CHAPTER 1 Are the sentences true or false?**
1 true
2 false. (Rosalia didn’t know where her sketchbook was.)
3 true
4 false (Rosalia doesn’t know where Nicoletta is now.)
5 true
6 true

**CHAPTER 2 Complete the sentences with the correct words.**
1 October 5
2 three weeks
3 1908
4 in winter
5 November 2

**CHAPTER 3 Put sentences a–f in the correct order.**
1 e
2 c
3 f
4 b
5 d
6 a

**CHAPTER 4 Check the four correct sentences.**
The four correct sentences are 2, 3, 4, and 6.

**CHAPTER 5 Match the sentence halves.**
1 c
2 d
3 a
4 f
5 e
6 b

**CHAPTER 6 Put sentences a–f in the correct order.**
1 c
2 b
3 f
4 d
5 a
6 e

**CHAPTER 7 Choose the correct words.**
1 first-class
2 Ellis Island
3 Watchmen
4 label
5 eyes

**CHAPTER 8 Are the sentences true or false?**
1 false. (Rosalia looks for Vincenzo, but doesn’t see him.)
2 false. (Rosalia was born in the next village, Rometta.)
3 true
4 true
5 false (Roberto had to go back to Italy.)`;

function normalizeQuotes(text: string): string {
  return text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');
}

function stripMarkdownBoldItalic(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .trim();
}

function normalizeMatchToken(text: string): string {
  return normalizeQuotes(stripMarkdownBoldItalic(text))
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const NUMBER_WORDS_TO_INT: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

function parseProseSelectedNumbers(line: string): number[] | null {
  const clean = normalizeQuotes(stripMarkdownBoldItalic(line)).replace(/^[(\[]+|[)\]]+$/g, '').trim();
  const proseRe =
    /^(?:the\s+(?:[a-z]+\s+)?)?(?:correct|true|false|right)\s+(?:sentences?|answers?|statements?|options?|items?)\s+(?:are|is)\s+(.+?)\.?$/i;
  const m = clean.match(proseRe);
  if (!m) return null;

  const listPart = m[1].replace(/\band\b/gi, ',');
  const nums = listPart
    .split(/[\s,;]+/)
    .map((tok) => tok.trim().toLowerCase())
    .filter(Boolean)
    .map((tok) => {
      if (/^\d+$/.test(tok)) return Number(tok);
      return NUMBER_WORDS_TO_INT[tok] ?? NaN;
    })
    .filter((n) => Number.isInteger(n) && n > 0);

  if (nums.length === 0) return null;
  return Array.from(new Set(nums));
}

function isStudentsOwnAnswersLine(line: string): boolean {
  const norm = normalizeQuotes(stripMarkdownBoldItalic(line))
    .replace(/[.!]+$/, '')
    .trim();
  return /^students?'?\s+own\s+answers?$/i.test(norm);
}

function isPossibleAnswersHeaderLine(line: string): boolean {
  const norm = normalizeQuotes(stripMarkdownBoldItalic(line)).trim();
  return /^(?:possible|suggested|sample|example)\s+answers?\s*:?\s*$/i.test(norm);
}

function classifyReadingCategory(title: string): ReadingSectionCategory {
  const lower = title.toLowerCase();
  if (/beyond\s+the\s+story|think\s+ahead|before.*read|pre[\s-]*reading/.test(lower)) {
    return 'pre_reading';
  }
  if (/vocab|word/.test(lower)) return 'vocabulary';
  if (/language|grammar/.test(lower)) return 'language';
  if (/discussion|critical/.test(lower)) return 'discussion';
  if (/project/.test(lower)) return 'project';
  return 'chapter_check';
}

function isContainerOnlyHeading(clean: string): boolean {
  return /^(?:activities|chapter\s+check|before\s+reading|after\s+reading|answer\s+key)$/i.test(
    clean
  );
}

function isSubSectionLabel(clean: string): boolean {
  return /^(?:think\s+ahead|focus\s+on\s+vocabulary|focus\s+on\s+language|discussion|project|beyond\s+the\s+story)$/i.test(
    clean
  );
}

interface RawParsedHeader {
  kind: 'h1' | 'h2' | 'section_label' | 'chapter' | 'activity';
  sectionGroupTitle?: string;
  title: string;
  instruction: string;
  rawLine: string;
}

function parseHeaderLine(rawLine: string): RawParsedHeader | null {
  const trimmed = rawLine.trim();
  if (!trimmed) return null;

  // Markdown heading # ... or ## ...
  const mdMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
  if (mdMatch) {
    const level = mdMatch[1].length;
    const clean = stripMarkdownBoldItalic(mdMatch[2]);
    if (level === 1) {
      return {
        kind: 'h1',
        title: clean,
        instruction: clean,
        rawLine: trimmed,
      };
    }
    const chapInMd = clean.match(/^(chapter|unit|part)\s+(\d+)\b[\s:.\-–]*(.*)$/i);
    if (chapInMd) {
      const cap =
        chapInMd[1][0].toUpperCase() + chapInMd[1].slice(1).toLowerCase() + ' ' + chapInMd[2];
      return {
        kind: 'chapter',
        sectionGroupTitle: cap,
        title: cap,
        instruction: chapInMd[3].trim() || cap,
        rawLine: trimmed,
      };
    }
    return {
      kind: 'h2',
      title: clean,
      instruction: clean,
      rawLine: trimmed,
    };
  }

  // Bold or plain section/chapter/exercise header
  const isBoldLine = /^\*\*[^*]+\*\*/.test(trimmed);
  const clean = stripMarkdownBoldItalic(trimmed);

  if (isSubSectionLabel(clean)) {
    return {
      kind: 'section_label',
      sectionGroupTitle: clean,
      title: clean,
      instruction: clean,
      rawLine: trimmed,
    };
  }

  // **CHAPTER 1 Are the sentences true or false?**
  const chapMatch = clean.match(/^(chapter|unit|part)\s+(\d+)\b[\s:.\-–]*(.*)$/i);
  if (chapMatch && (isBoldLine || /^(?:CHAPTER|UNIT|PART)\s+\d+/i.test(clean))) {
    const label =
      chapMatch[1][0].toUpperCase() + chapMatch[1].slice(1).toLowerCase() + ' ' + chapMatch[2];
    const rest = chapMatch[3].trim();
    return {
      kind: 'chapter',
      sectionGroupTitle: label,
      title: `${label} Check`,
      instruction: rest || label,
      rawLine: trimmed,
    };
  }

  // **READ & RESEARCH** Read 'Beyond the Story'...
  const tagHeaderMatch = clean.match(
    /^(READ\s*&\s*RESEARCH|RESEARCH|DECODE|THINK\s+CRITICALLY|COMMUNICATE|CREATE|COMPREHENSION\s+CHECK|MULTIPLE\s+CHOICE)\b[\s:.\-–]*(.*)$/i
  );
  if (
    tagHeaderMatch &&
    (isBoldLine ||
      /^(?:COMPREHENSION\s+CHECK|MULTIPLE\s+CHOICE)\b/i.test(clean))
  ) {
    const tag = tagHeaderMatch[1].replace(/\s+/g, ' ').trim().toUpperCase();
    return {
      kind: 'activity',
      title: tag,
      instruction: clean,
      rawLine: trimmed,
    };
  }

  // **1 Read the back cover...** or **3 RESEARCH Find answers...**
  const numHeaderMatch = clean.match(/^(\d+)[.)]?\s+(.+)$/);
  if (numHeaderMatch && isBoldLine) {
    const num = numHeaderMatch[1];
    const rest = numHeaderMatch[2].trim();
    const researchSub = rest.match(/^(RESEARCH|DECODE|THINK\s+CRITICALLY)\b/i);
    return {
      kind: 'activity',
      title: researchSub
        ? `Exercise ${num} (${researchSub[1].toUpperCase()})`
        : `Exercise ${num}`,
      instruction: clean,
      rawLine: trimmed,
    };
  }

  return null;
}

export function parseFalseRewrite(raw: string) {
  return raw.trim().match(/^(?:false|f|sai|s)\s*(?:→|->|(?:correction|sửa)\s*:)\s*(.+)$/iu)?.[1];
}

function parseTrueFalseAnswerLine(line: string) {
  const norm = normalizeQuotes(stripMarkdownBoldItalic(line)).trim();
  const numbered = parseNumberedLine(norm);
  const rewrite = numbered && parseFalseRewrite(numbered.value);
  if (rewrite) return { number: numbered.number, value: false, explanation: rewrite, correction: true };
  const m = norm.match(
    /^\(?\[?(\d+)\]?\)?\s*[.):\-]?\s+(true|false|t|f|correct|incorrect|right|wrong|đúng|sai)(?=$|[\s:.(|)\-—])(?:\s*[:.)|\-—]?\s*(.*))?$/i
  );
  if (!m) return null;
  const num = m[1];
  const rawTf = m[2].toLowerCase();
  const boolVal =
    rawTf === 'true' || rawTf === 't' || rawTf === 'correct' || rawTf === 'right' || rawTf === 'đúng';
  let tail = (m[3] ?? '').replace(/^[|:\-—]\s*/, '').trim();
  if (tail.startsWith('(') && tail.endsWith(')')) {
    tail = tail.slice(1, -1).trim();
  }
  return {
    number: num,
    value: boolVal,
    explanation: tail || undefined,
  };
}

function parseNumberedLine(line: string): { number: string; value: string } | null {
  const norm = stripMarkdownBoldItalic(line).trim();
  const m = norm.match(/^\(?\[?(\d{1,2})\]?\)?\s*[.):\-=>]?\s+(.+)$/);
  if (!m) return null;
  return {
    number: m[1],
    value: m[2].replace(/^(?:->|→|=)\s*/, '').trim(),
  };
}

/**
 * Làm sạch nhiễu copy từ PDF/Web dạng lặp từ quanh dấu `(1)` hoặc lặp cụm ở cuối câu:
 * VD: `No one (1) No one liked King John. King John.`
 *  -> `{ cleaned: '(1) No one liked King John.', echoHints: ['No one', 'King John'] }`
 */
function cleanCopiedAnswerNoise(rawLine: string): {
  cleaned: string;
  echoHints: string[];
} {
  let text = normalizeQuotes(rawLine).trim();
  const echoHints: string[] = [];

  // 1. Khử đoạn lặp ngay trước `(1)` / `[1]` khi nội dung sau `(1)` đã chứa sẵn cụm từ đó
  const inlinePreEcho = text.match(/^(.+?)\s+(\(\d{1,2}\)|\[\d{1,2}\])\s+(.+)$/);
  if (inlinePreEcho) {
    const pre = inlinePreEcho[1].trim();
    const marker = inlinePreEcho[2];
    const post = inlinePreEcho[3].trim();
    const preNorm = normalizeMatchToken(pre);
    const postNorm = normalizeMatchToken(post);
    if (
      preNorm.length >= 2 &&
      pre.length <= 50 &&
      !/[.!?]$/.test(pre) &&
      (postNorm.startsWith(preNorm) || postNorm.includes(preNorm))
    ) {
      echoHints.push(pre);
      text = `${marker} ${post}`;
    }
  }

  // 2. Khử cụm từ/tên lặp thừa ở cuối câu sau dấu chấm (VD: `... liked King John. King John.`)
  const trailingDup = text.match(/^(.+?[.!?])\s+([^.!?]{2,50}[.!?]?)$/);
  if (trailingDup) {
    const head = trailingDup[1].trim();
    const tail = trailingDup[2].trim();
    const headNorm = normalizeMatchToken(head);
    const tailNorm = normalizeMatchToken(tail);
    if (tailNorm.length >= 3 && headNorm.endsWith(tailNorm)) {
      echoHints.push(tail.replace(/[.!?]+$/, '').trim());
      text = head;
    }
  }

  return { cleaned: text, echoHints };
}

/**
 * Tách các dòng liệt kê đáp án ngắn trên cùng 1 hàng (VD: "1. B, 2. C, 3. A" hoặc "(1) ... (2) ...")
 * thành từng dòng riêng, đồng thời lọc bỏ nhãn đầu dòng "Answers:" / "Key:".
 */
function expandCompactAnswerLines(rawLines: string[]): string[] {
  const out: string[] = [];
  for (const rawLine of rawLines) {
    let { cleaned: line } = cleanCopiedAnswerNoise(rawLine);
    if (!line || /^#{1,6}\s+/.test(line)) continue;
    if (/^(?:answers?|answer\s+key|key|correct\s+order|order|đáp\s+án)\s*:/i.test(stripMarkdownBoldItalic(line))) {
      line = line.replace(/^[^:]+:\s*/, '').trim();
      if (!line) continue;
    }

    // Tách theo marker `(1) ... (2) ...` hoặc `[1] ... [2] ...` nằm cùng 1 dòng
    if (/\(\d{1,2}\)\s+\S|^\[\d{1,2}\]\s+\S/.test(line)) {
      const markerSplit = line
        .split(/(?:^|\s+)(?=(?:\(\d{1,2}\)|\[\d{1,2}\])\s+)/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (markerSplit.length > 1) {
        for (const chunk of markerSplit) {
          out.push(cleanCopiedAnswerNoise(chunk).cleaned);
        }
        continue;
      }
    }

    const clean = stripMarkdownBoldItalic(line).trim();
    if (/^\d{1,2}\s*(?:[.):\-=>]\s*|\s+)[^\n]+(?:[,;|]\s*\d{1,2}\s*(?:[.):\-=>]\s*|\s+))/.test(clean)) {
      const chunks = clean
        .split(/[;|]+/)
        .flatMap((part) => part.split(/,(?=\s*\d{1,2}(?:\s*[.):\-=>]|\s+))/))
        .map((s) => s.trim())
        .filter(Boolean);
      out.push(...chunks);
    } else {
      out.push(line);
    }
  }
  return out;
}

function detectOrderedOrMatchingPattern(
  instruction: string,
  numberedItems: Array<{ number: string; value: string }>
): 'ordering' | 'matching' | null {
  const ordering = /\b(?:order|sequence)\b|sắp xếp|thứ tự/iu.test(instruction);
  if (ordering && numberedItems.length >= 2 && numberedItems.every(it => /^\d+$/u.test(it.value))) {
    const ids = new Set(numberedItems.map(it => it.number));
    return numberedItems.every(it => ids.delete(it.value)) ? 'ordering' : null;
  }
  const allSingleLetters =
    numberedItems.length >= 2 &&
    numberedItems.every((it) => /^[a-z]$/i.test(it.value.trim()));
  if (!allSingleLetters) return null;

  const lower = instruction.toLowerCase();
  const uniqueLetters = new Set(numberedItems.map((it) => it.value.trim().toLowerCase()));
  if (uniqueLetters.size < numberedItems.length) return 'matching';
  if (ordering) {
    return 'ordering';
  }
  if (
    /\b(?:comprehension|multiple\s*choice|trắc\s+nghiệm)\b|choose\s+(?:the\s+(?:best|correct)|a,\s*b)/i.test(
      lower
    )
  ) {
    return 'matching';
  }
  if (/\bmatch\b/.test(lower)) {
    return 'matching';
  }
  // Nếu dùng chữ IN HOA A-D (VD: 1. B, 2. C, 3. A) thì chắc chắn là Trắc nghiệm / Matching, không phải Ordering a-f
  if (numberedItems.every((it) => /^[A-D]$/.test(it.value.trim()))) {
    return 'matching';
  }
  // Mặc định nếu không rõ vẫn ưu tiên ordering khi đề cập a-f, matching khi nói halves/columns
  if (/halves|pairs|definitions|columns/.test(lower)) {
    return 'matching';
  }
  return 'ordering';
}

function buildBlockFromBody(params: {
  idx: number;
  bookHeading: string | null;
  sectionGroupTitle: string;
  title: string;
  instruction: string;
  bodyLines: string[];
  rawLines: string[];
}): ParsedAnswerKeyBlock | null {
  const expandedBody = expandCompactAnswerLines(params.bodyLines);
  const hasPositiveNumber = expandedBody.some((l) => {
    const parsed = parseNumberedLine(l);
    return Boolean(parsed && parsed.number !== '0');
  });
  const cleanBody = expandedBody.filter((l) => {
    if (!hasPositiveNumber) return true;
    const parsed = parseNumberedLine(l);
    return !(parsed && parsed.number === '0');
  });
  if (cleanBody.length === 0) return null;

  const warnings: string[] = [];
  const sectionCategory = classifyReadingCategory(params.sectionGroupTitle);
  const rawText = params.rawLines.join('\n');

  // 1. Check for "Students' own answers"
  const studentsOwnIdx = cleanBody.findIndex((l) => isStudentsOwnAnswersLine(l));
  if (studentsOwnIdx !== -1) {
    const afterLines = cleanBody.slice(studentsOwnIdx + 1);
    let noteLines: string[] = [];
    let possibleHeaderIdx = afterLines.findIndex((l) =>
      isPossibleAnswersHeaderLine(l)
    );
    const possibleAnswersList: ReadingPossibleAnswerItem[] = [];
    let candidateIndices: number[] | undefined;

    if (possibleHeaderIdx !== -1) {
      noteLines = afterLines.slice(0, possibleHeaderIdx);
      const listLines = afterLines.slice(possibleHeaderIdx + 1);
      for (const ll of listLines) {
        const parsed = parseNumberedLine(ll);
        if (parsed) {
          possibleAnswersList.push({
            number: parsed.number,
            text: parsed.value,
          });
        } else {
          possibleAnswersList.push({ text: ll });
        }
      }
    } else {
      noteLines = afterLines;
    }

    for (const nl of noteLines) {
      const cand = parseProseSelectedNumbers(nl);
      if (cand) {
        candidateIndices = cand;
        break;
      }
    }

    const teacherRefParts: string[] = [];
    if (noteLines.length > 0) teacherRefParts.push(noteLines.join('\n'));
    if (possibleHeaderIdx !== -1) {
      teacherRefParts.push(afterLines.slice(possibleHeaderIdx).join('\n'));
    }
    const teacherReference = teacherRefParts.join('\n').trim() || 'Students’ own answers';

    const possibleAnswers: ReadingPossibleAnswersRef = {
      ...(possibleAnswersList.length > 0 ? { answers: possibleAnswersList } : {}),
      raw_text: teacherReference,
      ...(candidateIndices ? { candidate_indices: candidateIndices } : {}),
      ...(noteLines.length > 0 ? { note: noteLines.join(' ') } : {}),
    };

    const candidateAutoAnswerKey: ReadingAnswerKey = candidateIndices
      ? candidateIndices.map((n) => String(n))
      : null;

    const activityType: ReadingActivityType = 'short_answer';
    const items: ParsedAnswerKeyItem[] = possibleAnswersList.map((pa, idx) => ({
      number: pa.number ?? String(idx + 1),
      value: pa.text,
      rawLine: pa.number ? `${pa.number} ${pa.text}` : pa.text,
    }));

    return {
      id: `ak-blk-${params.idx}`,
      bookHeading: params.bookHeading,
      sectionGroupTitle: params.sectionGroupTitle,
      sectionCategory,
      title: params.title,
      instruction: params.instruction,
      activityType,
      detectedPattern: 'manual_open',
      gradingMode: 'manual',
      items,
      selectedNumbers: candidateIndices,
      candidateAutoAnswerKey,
      possibleAnswers,
      teacherReference,
      answerKey: null,
      itemExplanations: {},
      rawText,
      warnings,
    };
  }

  // 2. Check Prose Multi-Select (e.g., "The four correct sentences are 2, 3, 4, and 6.")
  for (const line of cleanBody) {
    const selectedNums = parseProseSelectedNumbers(line);
    if (selectedNums) {
      const answerArr = selectedNums.map((n) => String(n));
      return {
        id: `ak-blk-${params.idx}`,
        bookHeading: params.bookHeading,
        sectionGroupTitle: params.sectionGroupTitle,
        sectionCategory,
        title: params.title,
        instruction: params.instruction,
        activityType: 'multi_select',
        detectedPattern: 'multi_select',
        gradingMode: 'auto',
        items: selectedNums.map((n) => ({
          number: String(n),
          value: String(n),
          rawLine: line,
        })),
        selectedNumbers: selectedNums,
        answerKey: answerArr,
        itemExplanations: {},
        possibleAnswers: null,
        teacherReference: stripMarkdownBoldItalic(line),
        rawText,
        warnings,
      };
    }
  }

  // 3. Check True / False (with optional parenthetical explanation)
  const tfItems = cleanBody
    .map((l) => ({ raw: l, parsed: parseTrueFalseAnswerLine(l) }))
    .filter((x): x is { raw: string; parsed: NonNullable<typeof x.parsed> } => Boolean(x.parsed));

  if (tfItems.length >= 2 && tfItems.length === cleanBody.length) {
    const answerKey: Record<string, boolean> = {};
    const itemExplanations: Record<string, string> = {};
    const items: ParsedAnswerKeyItem[] = [];
    for (const tf of tfItems) {
      answerKey[tf.parsed.number] = tf.parsed.value;
      if (tf.parsed.explanation) {
        itemExplanations[tf.parsed.number] = tf.parsed.explanation;
      }
      items.push({
        number: tf.parsed.number,
        value: tf.parsed.value,
        explanation: tf.parsed.explanation,
        rawLine: tf.raw,
      });
    }
    return {
      id: `ak-blk-${params.idx}`,
      bookHeading: params.bookHeading,
      sectionGroupTitle: params.sectionGroupTitle,
      sectionCategory,
      title: params.title,
      instruction: params.instruction,
      activityType: 'true_false',
      detectedPattern: 'true_false',
      ...(tfItems.some(it => it.parsed.correction) ? { requiresCorrection: true } : {}),
      gradingMode: 'auto',
      items,
      answerKey,
      itemExplanations,
      possibleAnswers: null,
      teacherReference: null,
      rawText,
      warnings,
    };
  }

  // 4. Numbered list (Ordering vs Matching vs Gap-fill/Choose)
  const numbered = cleanBody
    .map((l) => ({ raw: l, parsed: parseNumberedLine(l) }))
    .filter(
      (x): x is { raw: string; parsed: { number: string; value: string } } =>
        Boolean(x.parsed)
    );

  if (numbered.length > 0) {
    const orderOrMatch = detectOrderedOrMatchingPattern(
      params.instruction,
      numbered.map((n) => n.parsed)
    );

    if (orderOrMatch === 'ordering') {
      const sorted = numbered.toSorted(
        (a, b) => Number(a.parsed.number) - Number(b.parsed.number)
      );
      const answerArr = sorted.map((it) => it.parsed.value.toLowerCase());
      return {
        id: `ak-blk-${params.idx}`,
        bookHeading: params.bookHeading,
        sectionGroupTitle: params.sectionGroupTitle,
        sectionCategory,
        title: params.title,
        instruction: params.instruction,
        activityType: 'ordering',
        detectedPattern: 'ordering',
        gradingMode: 'auto',
        items: sorted.map((it) => ({
          number: it.parsed.number,
          value: it.parsed.value.toLowerCase(),
          rawLine: it.raw,
        })),
        answerKey: answerArr,
        itemExplanations: {},
        possibleAnswers: null,
        teacherReference: null,
        rawText,
        warnings,
      };
    }

    if (orderOrMatch === 'matching') {
      const answerObj: Record<string, string> = {};
      for (const it of numbered) {
        answerObj[it.parsed.number] = it.parsed.value.toLowerCase();
      }
      const lowerHeadingInstr = `${params.title} ${params.instruction}`.toLowerCase();
      const allLettersMcqRange = numbered.every((n) =>
        /^[a-d]$/i.test(n.parsed.value.trim())
      );
      const allUppercaseMcq = numbered.every((n) =>
        /^[A-D]$/.test(n.parsed.value.trim())
      );
      const looksLikeMcqKey =
        allLettersMcqRange &&
        (allUppercaseMcq ||
          /(?:comprehension|multiple\s*choice|choose\s+(?:the\s+(?:best|correct)|a,\s*b)|trắc\s+nghiệm)/i.test(
            lowerHeadingInstr
          )) &&
        !/\bmatch\b/i.test(lowerHeadingInstr);

      return {
        id: `ak-blk-${params.idx}`,
        bookHeading: params.bookHeading,
        sectionGroupTitle: params.sectionGroupTitle,
        sectionCategory,
        title: params.title,
        instruction: params.instruction,
        activityType: looksLikeMcqKey ? 'multiple_choice' : 'matching',
        detectedPattern: looksLikeMcqKey ? 'multiple_choice' : 'matching',
        gradingMode: 'auto',
        items: numbered.map((it) => ({
          number: it.parsed.number,
          value: it.parsed.value.toLowerCase(),
          rawLine: it.raw,
        })),
        answerKey: answerObj,
        itemExplanations: {},
        possibleAnswers: null,
        teacherReference: null,
        rawText,
        warnings,
      };
    }

    // Gap-fill & Choose the correct words ("1 October 5", "1 first-class"...)
    const answerObj: Record<string, string> = {};
    for (const it of numbered) {
      answerObj[it.parsed.number] = it.parsed.value;
    }
    const lowerInstr = params.instruction.toLowerCase();
    const looksLikeInlineChoose =
      /\bchoose\s+the\s+correct\s+words?\b/.test(lowerInstr);

    return {
      id: `ak-blk-${params.idx}`,
      bookHeading: params.bookHeading,
      sectionGroupTitle: params.sectionGroupTitle,
      sectionCategory,
      title: params.title,
      instruction: params.instruction,
      activityType: looksLikeInlineChoose ? 'inline_choice' : 'fill_word_bank',
      detectedPattern: 'fill_or_choice',
      gradingMode: 'auto',
      items: numbered.map((it) => ({
        number: it.parsed.number,
        value: it.parsed.value,
        rawLine: it.raw,
      })),
      answerKey: answerObj,
      itemExplanations: {},
      possibleAnswers: null,
      teacherReference: numbered.map((it) => `${it.parsed.number}. ${it.parsed.value}`).join('\n'),
      rawText,
      warnings,
    };
  }

  warnings.push('Không nhận diện rõ cấu trúc đáp án — chuyển sang GV tự chấm.');
  return {
    id: `ak-blk-${params.idx}`,
    bookHeading: params.bookHeading,
    sectionGroupTitle: params.sectionGroupTitle,
    sectionCategory,
    title: params.title,
    instruction: params.instruction,
    activityType: 'short_answer',
    detectedPattern: 'manual_open',
    gradingMode: 'manual',
    items: [],
    answerKey: null,
    itemExplanations: {},
    possibleAnswers: { raw_text: cleanBody.join('\n') },
    teacherReference: cleanBody.join('\n'),
    rawText,
    warnings,
  };
}

/**
 * Bộ Parser Thông minh cho Đáp án Graded Readers (Extensive Reading).
 * Hỗ trợ Markdown headings, tiêu đề in đậm, nháy thẳng/cong, Students' own answers,
 * Possible answers, True/False kèm giải thích trong ngoặc, Prose Multi-select,
 * Ordering/Matching (1 e..), Gap-fill & Choose words.
 */
export function parseReadingBulkAnswerKey(
  rawInput: string
): ParsedBulkReadingAnswerKeyResult {
  const sourceLines = (rawInput ?? '').split(/\r\n?|\n/);
  const lines = sourceLines.map(normalizeQuotes);
  const globalWarnings: string[] = [];

  let bookTitle: string | null = null;
  let currentBookHeading: string | null = null;
  let currentSectionGroup = 'General';

  let currentBlockMeta: {
    sectionGroupTitle: string;
    title: string;
    instruction: string;
    bodyLines: string[];
    rawLines: string[];
  } | null = null;

  const blocks: ParsedAnswerKeyBlock[] = [];
  let blockCounter = 0;

  const flushCurrent = () => {
    if (!currentBlockMeta) return;
    if (currentBlockMeta.bodyLines.some((l) => l.trim().length > 0)) {
      blockCounter += 1;
      const built = buildBlockFromBody({
        idx: blockCounter,
        bookHeading: currentBookHeading,
        sectionGroupTitle: currentBlockMeta.sectionGroupTitle,
        title: currentBlockMeta.title,
        instruction: currentBlockMeta.instruction,
        bodyLines: currentBlockMeta.bodyLines,
        rawLines: currentBlockMeta.rawLines,
      });
      if (built) blocks.push(built);
    }
    currentBlockMeta = null;
  };

  for (const [index, rawLine] of lines.entries()) {
    const sourceLine = sourceLines[index];
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (currentBlockMeta) {
        currentBlockMeta.rawLines.push(sourceLine);
      }
      continue;
    }

    const header = parseHeaderLine(rawLine);
    if (header) {
      if (header.kind === 'h1') {
        flushCurrent();
        if (!bookTitle && !/^beyond\s+the\s+story$/i.test(header.title)) {
          bookTitle = header.title;
        }
        currentBookHeading = header.title;
        currentSectionGroup = header.title;
        continue;
      }

      if (header.kind === 'h2') {
        flushCurrent();
        if (!isContainerOnlyHeading(header.title)) {
          currentSectionGroup = header.title;
        }
        continue;
      }

      if (header.kind === 'section_label') {
        flushCurrent();
        currentSectionGroup = header.sectionGroupTitle || header.title;
        continue;
      }

      if (header.kind === 'chapter') {
        flushCurrent();
        currentSectionGroup = header.sectionGroupTitle || header.title;
        currentBlockMeta = {
          sectionGroupTitle: currentSectionGroup,
          title: header.title,
          instruction: header.instruction,
          bodyLines: [],
          rawLines: [sourceLine],
        };
        continue;
      }

      if (header.kind === 'activity') {
        flushCurrent();
        currentBlockMeta = {
          sectionGroupTitle: currentSectionGroup,
          title: header.title,
          instruction: header.instruction,
          bodyLines: [],
          rawLines: [sourceLine],
        };
        continue;
      }
    }

    if (!currentBlockMeta) {
      currentBlockMeta = {
        sectionGroupTitle: currentSectionGroup,
        title: currentSectionGroup,
        instruction: currentSectionGroup,
        bodyLines: [trimmed],
        rawLines: [sourceLine],
      };
    } else {
      currentBlockMeta.bodyLines.push(trimmed);
      currentBlockMeta.rawLines.push(sourceLine);
    }
  }

  flushCurrent();

  if (blocks.length === 0) {
    globalWarnings.push(
      'Chưa phát hiện khối đáp án hợp lệ nào. Hãy kiểm tra tiêu đề in đậm (VD: **CHAPTER 1 ...**) hoặc heading Markdown (# / ##).'
    );
  }

  return {
    bookTitle: bookTitle ?? currentBookHeading,
    blocks,
    globalWarnings,
  };
}

// ============================================================================
// SMART FUZZY MATCHING TO EXISTING BOOK + ANSWER RE-MAPPING + AUTO-SCAFFOLD
// ============================================================================

function resolveCaseInsensitiveChoice(
  rawText: string,
  candidates: readonly string[]
): string | null {
  const normTarget = normalizeQuotes(rawText).trim().toLowerCase();
  if (!normTarget) return null;
  for (const cand of candidates) {
    if (normalizeQuotes(cand).trim().toLowerCase() === normTarget) {
      return cand;
    }
  }
  return null;
}

/**
 * Ánh xạ answerKey của parser sang đúng schema ID/option thật của ReadingActivityRecord trên DB.
 */
export function remapParsedAnswerKeyForActivity(
  block: ParsedAnswerKeyBlock,
  targetActivity: ReadingActivityRecord | null,
  effectiveGradingMode: 'auto' | 'manual'
): {
  mappedAnswerKey: ReadingAnswerKey;
  itemExplanations: Record<string, string>;
} {
  if (effectiveGradingMode === 'manual') {
    return { mappedAnswerKey: null, itemExplanations: {} };
  }

  const baseKey =
    block.gradingMode === 'manual' && block.candidateAutoAnswerKey !== undefined
      ? block.candidateAutoAnswerKey
      : block.answerKey;

  if (!targetActivity || baseKey === null || baseKey === undefined) {
    return {
      mappedAnswerKey: baseKey ?? null,
      itemExplanations: block.itemExplanations ?? {},
    };
  }

  const tType = targetActivity.activity_type;

  // 1. True/False: map 1-based number keys to db items[idx].id
  if (
    tType === 'true_false' &&
    typeof baseKey === 'object' &&
    !Array.isArray(baseKey)
  ) {
    const p = targetActivity.payload as TrueFalsePayload;
    const items = p?.items ?? [];
    const mapped: Record<string, boolean> = {};
    const mappedExpl: Record<string, string> = {};
    for (const [numKey, val] of Object.entries(baseKey as Record<string, boolean>)) {
      const idx = Number(numKey) - 1;
      const dbItem =
        items.find((it) => it.id === numKey) ??
        (Number.isInteger(idx) && idx >= 0 && idx < items.length ? items[idx] : undefined);
      const targetId = dbItem?.id ?? numKey;
      mapped[targetId] = Boolean(val);
      if (block.itemExplanations[numKey]) {
        mappedExpl[targetId] = block.itemExplanations[numKey];
      }
    }
    return { mappedAnswerKey: mapped, itemExplanations: mappedExpl };
  }

  // 2. Multi-select: map 1-based indices [1, 3, 4] to db items[idx].id
  if (tType === 'multi_select' && Array.isArray(baseKey)) {
    const p = targetActivity.payload as MultiSelectPayload;
    const items = p?.items ?? [];
    const mappedIds = baseKey.map((numKey) => {
      const idx = Number(numKey) - 1;
      const dbItem =
        items.find((it) => it.id === String(numKey)) ??
        (Number.isInteger(idx) && idx >= 0 && idx < items.length ? items[idx] : undefined);
      return dbItem?.id ?? String(numKey);
    });
    return { mappedAnswerKey: mappedIds, itemExplanations: {} };
  }

  // 3. Ordering: map letters 'e', 'c' OR full sentence order to db items[i].id
  if (tType === 'ordering' && Array.isArray(baseKey)) {
    const p = targetActivity.payload as OrderingPayload;
    const items = p?.items ?? [];
    const mappedOrder = matchOrderingTargets(
      baseKey.map((x) => String(x)),
      items
    );
    return { mappedAnswerKey: mappedOrder, itemExplanations: {} };
  }

  // 4. Matching: map left 1 -> db left_items[idx].id, right 'c'/text -> db right_items matching id/text/overlap
  if (
    tType === 'matching' &&
    typeof baseKey === 'object' &&
    !Array.isArray(baseKey)
  ) {
    const p = targetActivity.payload as MatchingPayload;
    const lefts = p?.left_items ?? [];
    const rights = p?.right_items ?? [];
    const mapped: Record<string, string> = {};
    for (const [lKey, rVal] of Object.entries(baseKey as Record<string, string>)) {
      const idx = Number(lKey) - 1;
      const dbLeft =
        lefts.find((it) => it.id === lKey) ??
        (Number.isInteger(idx) && idx >= 0 && idx < lefts.length ? lefts[idx] : undefined);
      const matchedRight = resolveMatchingRightValue(String(rVal), dbLeft?.text, rights);
      mapped[dbLeft?.id ?? lKey] = matchedRight ?? String(rVal);
    }
    return { mappedAnswerKey: mapped, itemExplanations: {} };
  }

  // 4b. Multiple Choice: map question IDs to lowercase option IDs ('a'|'b'|'c'|'d') including full-text overlap
  if (tType === 'multiple_choice' && typeof baseKey === 'object') {
    const p = targetActivity.payload as MultipleChoicePayload;
    const items = p?.items ?? [];
    const mapped: Record<string, string> = {};
    const entries: Array<[string, string]> = Array.isArray(baseKey)
      ? baseKey.map((val, idx) => [String(idx + 1), String(val)])
      : Object.entries(baseKey as Record<string, string>).map(([k, v]) => [k, String(v)]);
    for (const [qKey, optVal] of entries) {
      const idx = Number(qKey) - 1;
      const dbItem =
        items.find((it) => it.id === qKey) ??
        (Number.isInteger(idx) && idx >= 0 && idx < items.length ? items[idx] : undefined);
      const resolved = resolveMultipleChoiceOptionFromText(dbItem, String(optVal));
      mapped[dbItem?.id ?? qKey] = resolved ?? String(optVal).trim().toLowerCase();
    }
    return { mappedAnswerKey: mapped, itemExplanations: {} };
  }

  // 5. Inline Choice: map phrase OR full sentence to exact option casing in db item.options
  if (
    tType === 'inline_choice' &&
    typeof baseKey === 'object' &&
    !Array.isArray(baseKey)
  ) {
    const p = targetActivity.payload as InlineChoicePayload;
    const items = p?.items ?? [];
    const mapped: Record<string, string> = {};
    for (const [numKey, rawVal] of Object.entries(baseKey as Record<string, string>)) {
      const idx = Number(numKey) - 1;
      const dbItem =
        items.find((it) => it.id === numKey) ??
        (Number.isInteger(idx) && idx >= 0 && idx < items.length ? items[idx] : undefined);
      const matchedOpt = dbItem
        ? resolveInlineChoiceFromInput(dbItem, String(rawVal))
        : null;
      mapped[dbItem?.id ?? numKey] = matchedOpt ?? String(rawVal).trim();
    }
    return { mappedAnswerKey: mapped, itemExplanations: {} };
  }

  // 6. Fill Word Bank (or full-sentence extraction): map phrase or completed sentence to exact word_bank casing
  if (
    tType === 'fill_word_bank' &&
    typeof baseKey === 'object' &&
    !Array.isArray(baseKey)
  ) {
    const p = targetActivity.payload as FillWordBankPayload;
    const bank = p?.word_bank ?? [];
    const blankIds =
      p?.variant === 'cloze_passage'
        ? p.blank_ids ?? []
        : (p?.items ?? []).map((it) => it.id);
    const mapped: Record<string, string> = {};
    for (const [numKey, rawVal] of Object.entries(baseKey as Record<string, string>)) {
      const idx = Number(numKey) - 1;
      const dbId =
        blankIds.find((id) => id === numKey) ??
        (Number.isInteger(idx) && idx >= 0 && idx < blankIds.length
          ? blankIds[idx]
          : numKey);
      const extracted = extractAnswerValueForFillWordBankItem(p, dbId, String(rawVal), bank);
      mapped[dbId] = extracted;
    }
    return { mappedAnswerKey: mapped, itemExplanations: {} };
  }

  return {
    mappedAnswerKey: baseKey,
    itemExplanations: block.itemExplanations ?? {},
  };
}

/**
 * Tạo khung ReadingActivityPayload chuẩn cho chế độ Auto-Scaffold khi sách chưa có activity đích.
 */
export function buildScaffoldForAnswerKeyBlock(
  block: ParsedAnswerKeyBlock,
  effectiveGradingMode: 'auto' | 'manual'
): {
  activityType: ReadingActivityType;
  payload: ReadingActivityPayload;
  answerKey: ReadingAnswerKey;
} {
  if (effectiveGradingMode === 'manual') {
    const questions =
      block.possibleAnswers?.answers && block.possibleAnswers.answers.length > 0
        ? block.possibleAnswers.answers.map((pa, idx) => ({
            id: pa.number ?? String(idx + 1),
            prompt: `Câu ${pa.number ?? idx + 1}: Trả lời theo nội dung đã đọc / nghiên cứu`,
            placeholder: 'Nhập câu trả lời của em bằng tiếng Anh...',
          }))
        : [
            {
              id: '1',
              prompt: block.instruction || block.title,
              placeholder: 'Nhập câu trả lời tự luận của em...',
            },
          ];

    const payload: ShortAnswerPayload = {
      questions,
      ...(block.teacherReference ? { reference_note: block.teacherReference } : {}),
    };
    return {
      activityType: 'short_answer',
      payload,
      answerKey: null,
    };
  }

  if (block.detectedPattern === 'true_false') {
    const count = Math.max(1, block.items.length);
    const items = Array.from({ length: count }, (_, idx) => {
      const num = block.items[idx]?.number ?? String(idx + 1);
      return {
        id: num,
        text: `Câu ${num} (${block.title})`,
      };
    });
    const payload: TrueFalsePayload = { items, ...(block.requiresCorrection ? { require_false_reason: true } : {}) };
    return {
      activityType: 'true_false',
      payload,
      answerKey: block.answerKey,
    };
  }

  if (
    block.detectedPattern === 'multi_select' ||
    (block.candidateAutoAnswerKey && Array.isArray(block.candidateAutoAnswerKey))
  ) {
    const nums = block.selectedNumbers ?? [1, 2, 3, 4];
    const maxNum = Math.max(4, ...nums);
    const payload: MultiSelectPayload = {
      max_select: nums.length,
      items: Array.from({ length: maxNum }, (_, idx) => ({
        id: String(idx + 1),
        text: `Câu số ${idx + 1}`,
      })),
    };
    return {
      activityType: 'multi_select',
      payload,
      answerKey: nums.map((n) => String(n)),
    };
  }

  if (block.detectedPattern === 'ordering') {
    const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].slice(
      0,
      Math.max(4, block.items.length)
    );
    const payload: OrderingPayload = {
      items: letters.map((l) => ({
        id: l,
        label: l,
        text: `Câu (${l})`,
      })),
    };
    return {
      activityType: 'ordering',
      payload,
      answerKey: block.answerKey,
    };
  }

  if (block.detectedPattern === 'multiple_choice') {
    const answerObj =
      block.answerKey && !Array.isArray(block.answerKey)
        ? (block.answerKey as Record<string, string>)
        : {};
    const items = (block.items.length > 0 ? block.items : [{ number: '1', value: 'a' }]).map(
      (it) => ({
        id: it.number,
        prompt: `Câu ${it.number} (${block.title})`,
        options: [
          { id: 'a', text: 'Option A' },
          { id: 'b', text: 'Option B' },
          { id: 'c', text: 'Option C' },
          { id: 'd', text: 'Option D' },
        ],
      })
    );
    const payload: MultipleChoicePayload = { items };
    return {
      activityType: 'multiple_choice',
      payload,
      answerKey: Object.keys(answerObj).length > 0 ? answerObj : null,
    };
  }

  if (block.detectedPattern === 'matching') {
    const count = Math.max(2, block.items.length);
    const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].slice(0, count);
    const payload: MatchingPayload = {
      left_items: Array.from({ length: count }, (_, idx) => ({
        id: String(idx + 1),
        text: `Vế trái ${idx + 1}`,
      })),
      right_items: letters.map((l) => ({
        id: l,
        text: `Vế phải (${l})`,
      })),
    };
    return {
      activityType: 'matching',
      payload,
      answerKey: block.answerKey,
    };
  }

  // Gap-fill / Choose the correct words: sinh phiếu điền cụm từ (word_bank xếp alphabet chống lộ)
  const words = block.items.map((it) => String(it.value).trim()).filter(Boolean);
  const sortedBank = words.toSorted((a, b) =>
    a.toLowerCase().localeCompare(b.toLowerCase())
  );
  const payload: FillWordBankPayload = {
    variant: 'sentence_list',
    reusable: false,
    word_bank: sortedBank,
    items: block.items.map((it) => ({
      id: it.number,
      text: `Câu ${it.number}: _________`,
    })),
  };
  return {
    activityType: 'fill_word_bank',
    payload,
    answerKey: block.answerKey,
  };
}

function scoreSectionSimilarity(
  block: ParsedAnswerKeyBlock,
  section: ReadingSectionRecord
): number {
  const bGroup = normalizeMatchToken(block.sectionGroupTitle);
  const bTitle = normalizeMatchToken(block.title);
  const sTitle = normalizeMatchToken(section.title);

  const chapB = (bGroup || bTitle).match(/\b(?:chapter|unit|part)\s+(\d+)\b/);
  const chapS = sTitle.match(/\b(?:chapter|unit|part)\s+(\d+)\b/);
  if (chapB && chapS) {
    return chapB[1] === chapS[1] ? 100 : 0;
  }

  if (bGroup === sTitle || bTitle === sTitle) return 95;
  if (/beyond\s+the\s+story/.test(bGroup) && /beyond\s+the\s+story/.test(sTitle)) {
    return 95;
  }
  if (/think\s+ahead/.test(bGroup) && /think\s+ahead/.test(sTitle)) {
    return 95;
  }
  if (sTitle.includes(bGroup) || bGroup.includes(sTitle)) return 65;
  return 0;
}

function scoreActivitySimilarity(
  block: ParsedAnswerKeyBlock,
  act: ReadingActivityRecord
): number {
  let score = 0;
  const bInstr = normalizeMatchToken(block.instruction);
  const aInstr = normalizeMatchToken(act.instruction);
  const bTitle = normalizeMatchToken(block.title);
  const aTitle = normalizeMatchToken(act.title ?? '');

  // Exercise number match ("1", "2", "3")
  const bNum = block.instruction.match(/^\s*(\d+)[.)\s]/);
  const aNum =
    act.instruction.match(/^\s*(\d+)[.)\s]/) ??
    (act.title ?? '').match(/exercise\s+(\d+)/i);
  if (bNum && aNum && bNum[1] === aNum[1]) {
    score += 45;
  }

  if (/\bresearch\b/.test(bTitle + ' ' + bInstr) && /\bresearch\b/.test(aTitle + ' ' + aInstr)) {
    score += 40;
  }
  if (/\bback\s+cover\b/.test(bInstr) && /\bback\s+cover\b/.test(aInstr)) {
    score += 45;
  }
  if (/\b1910\b/.test(bInstr) && /\b1910\b/.test(aInstr)) {
    score += 45;
  }
  if (/\bellis\s+island\b/.test(bInstr) && /\bellis\s+island\b/.test(aInstr)) {
    score += 35;
  }

  if (bInstr && aInstr && (bInstr === aInstr || aInstr.includes(bInstr) || bInstr.includes(aInstr))) {
    score += 40;
  } else if (bInstr && aInstr) {
    const bTokens = new Set(bInstr.split(' ').filter((w) => w.length > 2));
    const aTokens = new Set(aInstr.split(' ').filter((w) => w.length > 2));
    let overlap = 0;
    for (const t of bTokens) {
      if (aTokens.has(t)) overlap += 1;
    }
    score += Math.min(35, overlap * 8);
  }

  // Activity type compatibility bonus
  if (block.detectedPattern === 'true_false' && act.activity_type === 'true_false') {
    score += 20;
  } else if (
    (block.detectedPattern === 'multiple_choice' || block.detectedPattern === 'matching') &&
    act.activity_type === 'multiple_choice'
  ) {
    score += block.detectedPattern === 'multiple_choice' ? 22 : 16;
  } else if (block.detectedPattern === 'ordering' && act.activity_type === 'ordering') {
    score += 20;
  } else if (block.detectedPattern === 'matching' && act.activity_type === 'matching') {
    score += 20;
  } else if (
    block.detectedPattern === 'fill_or_choice' &&
    (act.activity_type === 'fill_word_bank' || act.activity_type === 'inline_choice')
  ) {
    score += 20;
  } else if (block.detectedPattern === 'multi_select' && act.activity_type === 'multi_select') {
    score += 20;
  } else if (
    block.detectedPattern === 'manual_open' &&
    (act.activity_type === 'short_answer' || act.activity_type === 'writing_project')
  ) {
    score += 15;
  }

  return score;
}

/**
 * Khớp mờ (Fuzzy Match) toàn bộ các khối đáp án đã bóc tách với Sections & Activities
 * hiện có của cuốn sách Đọc mở rộng, chuẩn bị sẵn ánh xạ hoặc khung Auto-Scaffold.
 */
export function matchParsedAnswerKeysToBook(
  blocks: readonly ParsedAnswerKeyBlock[],
  sections: readonly ReadingSectionRecord[],
  activities: readonly ReadingActivityRecord[]
): ReadingAnswerKeyPreviewMatch[] {
  const usedActivityIds = new Set<string>();

  return blocks.map((block) => {
    // 1. Find best matching Section
    let bestSec: ReadingSectionRecord | null = null;
    let bestSecScore = 0;
    for (const sec of sections) {
      const sScore = scoreSectionSimilarity(block, sec);
      if (sScore > bestSecScore) {
        bestSecScore = sScore;
        bestSec = sec;
      }
    }

    // 2. Find best matching Activity inside matched section (or fallback across book if section score >= 65)
    let bestAct: ReadingActivityRecord | null = null;
    let bestActScore = 0;

    if (bestSec && bestSecScore >= 65) {
      const secActs = activities.filter(
        (a) => a.section_id === bestSec!.id && !usedActivityIds.has(a.id)
      );
      if (secActs.length === 1 && bestSecScore >= 90) {
        bestAct = secActs[0];
        bestActScore = 85 + scoreActivitySimilarity(block, bestAct);
      } else {
        for (const act of secActs) {
          const aScore = scoreActivitySimilarity(block, act);
          if (aScore > bestActScore) {
            bestActScore = aScore;
            bestAct = act;
          }
        }
      }
    }

    const totalScore = bestSecScore + bestActScore;
    const isMatchedActivity = Boolean(bestAct && bestSecScore >= 65 && bestActScore >= 30);
    if (isMatchedActivity && bestAct) {
      usedActivityIds.add(bestAct.id);
    }

    const matchedActivity = isMatchedActivity ? bestAct : null;
    const effectiveGradingMode: 'auto' | 'manual' = block.gradingMode;
    const { mappedAnswerKey } = remapParsedAnswerKeyForActivity(
      block,
      matchedActivity,
      effectiveGradingMode
    );
    const scaffold = buildScaffoldForAnswerKeyBlock(block, effectiveGradingMode);

    let matchReason = 'Chưa có bài tương ứng — đề xuất Auto-Scaffold mới';
    if (matchedActivity && bestSec) {
      matchReason = `Khớp "${bestSec.title} → ${matchedActivity.title || matchedActivity.instruction.slice(0, 32)}"`;
    } else if (bestSec && bestSecScore >= 65) {
      matchReason = `Khớp chương "${bestSec.title}" (chưa có activity khớp — có thể tạo khung mới vào chương này)`;
    }

    return {
      block,
      matchedSection: bestSecScore >= 65 ? bestSec : null,
      matchedActivity,
      matchScore: totalScore,
      matchReason,
      action: matchedActivity ? 'update_existing' : 'scaffold_new',
      effectiveGradingMode,
      mappedAnswerKey,
      scaffoldPayload: scaffold.payload,
      scaffoldActivityType: scaffold.activityType,
    };
  });
}

// ============================================================================
// SINGLE-ACTIVITY BULK ANSWER KEY PARSER (TRÌNH SỬA TỪNG BÀI TẬP)
// ============================================================================

export interface ParsedSingleActivityBulkAnswerKeyResult {
  answerKey?: ReadingAnswerKey;
  itemExplanations?: Record<string, string>;
  updatedPayload?: ReadingActivityPayload;
  teacherReference?: string;
  matchedCount: number;
  totalTargetCount: number;
  summaryLabel: string;
}

function splitValueAndExplanation(rawVal: string): { value: string; explanation?: string } {
  const s = rawVal.trim();
  const pipeIdx = s.indexOf('|');
  if (pipeIdx > 0) {
    return {
      value: s.slice(0, pipeIdx).trim(),
      explanation: s.slice(pipeIdx + 1).trim() || undefined,
    };
  }
  const parenM = s.match(/^([^(]+?)\s*\(([^)]{3,})\)\s*$/);
  if (parenM) {
    return {
      value: parenM[1].trim(),
      explanation: parenM[2].trim() || undefined,
    };
  }
  return { value: s };
}

function tokenizeWordsForSimilarity(text: string): string[] {
  return normalizeMatchToken(text).split(' ').filter(Boolean);
}

function escapeRegExpForParser(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildFlexiblePhraseRegex(words: string[]): RegExp | null {
  if (words.length === 0) return null;
  const pattern = words.map((w) => escapeRegExpForParser(w)).join('\\W+');
  return new RegExp(`(?:^|\\W)(${pattern})(?=$|\\W)`, 'i');
}

function scoreSentenceTokenOverlap(a: string, b: string): number {
  const tokA = tokenizeWordsForSimilarity(a);
  const tokB = tokenizeWordsForSimilarity(b);
  if (tokA.length === 0 || tokB.length === 0) return 0;
  const setA = new Set(tokA);
  const setB = new Set(tokB);
  let shared = 0;
  for (const w of setB) {
    if (setA.has(w)) shared += 1;
  }
  return shared / Math.max(setB.size, Math.min(setA.size, setB.size));
}

function cleanExtractedGapToken(raw: string): string {
  return raw
    .replace(/^[\s,.;:!?'"“”‘’(\[]+/, '')
    .replace(/[\s,.;:!?'"“”‘’)\]]+$/, '')
    .trim();
}

/**
 * So sánh một câu trả lời đầy đủ (VD: "No one liked King John.") với mẫu câu có chỗ trống
 * (VD: "_________ liked King John." hoặc "People <u>hated</u> King John.") để rút ra ĐÚNG cụm từ điền vào chỗ trống.
 */
function extractGapAnswerFromTemplate(
  templateText: string,
  rawAnswerOrSentence: string,
  wordBank: string[] = []
): string {
  const candidate = normalizeQuotes(stripMarkdownBoldItalic(rawAnswerOrSentence)).trim();
  if (!candidate) return candidate;

  // 1. Nếu bản thân đầu vào đã là 1 từ/cụm khớp chính xác với Word Bank -> trả về ngay
  const directBankMatch = resolveCaseInsensitiveChoice(
    cleanExtractedGapToken(candidate),
    wordBank
  );
  if (directBankMatch) return directBankMatch;

  // 2. Xác định mẫu có blank (`___`, `{{1}}`, `....`) hay `<u>...</u>`
  const blankMatch = templateText.match(
    /(<u>.*?<\/u>|\{\{\d+\}\}|_{2,}|\.{3,})/i
  );
  const candWords = tokenizeWordsForSimilarity(candidate);
  const templateCleanWords = tokenizeWordsForSimilarity(
    templateText.replace(/<u>.*?<\/u>|\{\{\d+\}\}|_{2,}|\.{3,}/gi, ' ')
  );

  // Đầu vào ngắn (1-3 từ) và không chứa phần khung tĩnh của câu mẫu -> xem như đáp án trực tiếp
  if (
    candWords.length <= 3 &&
    (templateCleanWords.length === 0 ||
      candWords.every((w) => !templateCleanWords.includes(w)))
  ) {
    return cleanExtractedGapToken(candidate);
  }

  // 3. Đối chiếu prefix & suffix quanh chỗ trống của câu mẫu
  if (blankMatch && blankMatch.index !== undefined) {
    const rawPrefix = templateText.slice(0, blankMatch.index);
    const rawSuffix = templateText.slice(blankMatch.index + blankMatch[0].length);
    const prefixWords = tokenizeWordsForSimilarity(rawPrefix);
    const suffixWords = tokenizeWordsForSimilarity(rawSuffix);

    let sliceStart = 0;
    let sliceEnd = candidate.length;

    if (prefixWords.length > 0) {
      const anchorPrefix = prefixWords.slice(-Math.min(5, prefixWords.length));
      const preRe = buildFlexiblePhraseRegex(anchorPrefix);
      const pm = preRe ? candidate.match(preRe) : null;
      if (pm && pm.index !== undefined) {
        const innerOffset = pm[0].toLowerCase().indexOf(pm[1].toLowerCase());
        sliceStart = pm.index + (innerOffset >= 0 ? innerOffset : 0) + pm[1].length;
      }
    }

    if (suffixWords.length > 0) {
      const anchorSuffix = suffixWords.slice(0, Math.min(5, suffixWords.length));
      const sufRe = buildFlexiblePhraseRegex(anchorSuffix);
      const tailSlice = candidate.slice(sliceStart);
      const sm = sufRe ? tailSlice.match(sufRe) : null;
      if (sm && sm.index !== undefined) {
        const innerOffset = sm[0].toLowerCase().indexOf(sm[1].toLowerCase());
        sliceEnd = sliceStart + sm.index + (innerOffset >= 0 ? innerOffset : 0);
      }
    }

    if (sliceStart < sliceEnd) {
      const mid = cleanExtractedGapToken(candidate.slice(sliceStart, sliceEnd));
      if (mid && mid.length < candidate.length) {
        return resolveCaseInsensitiveChoice(mid, wordBank) ?? mid;
      }
    }
  }

  // 4. Fallback Word Bank: tìm cụm trong Word Bank xuất hiện trong câu hoàn chỉnh nhưng KHÔNG nằm trong phần tĩnh của mẫu
  if (wordBank.length > 0) {
    const templatePlainNorm = ` ${normalizeMatchToken(
      templateText.replace(/<u>.*?<\/u>|\{\{\d+\}\}|_{2,}|\.{3,}/gi, ' ')
    )} `;
    const candPlainNorm = ` ${normalizeMatchToken(candidate)} `;
    const candidatesInSentence = wordBank.filter((w) => {
      const wn = normalizeMatchToken(w);
      return wn.length > 0 && candPlainNorm.includes(` ${wn} `) && !templatePlainNorm.includes(` ${wn} `);
    });
    if (candidatesInSentence.length === 1) {
      return candidatesInSentence[0];
    }
    if (candidatesInSentence.length > 1) {
      // Chọn từ dài nhất (ưu tiên cụm nhiều từ)
      return candidatesInSentence.toSorted((a, b) => b.length - a.length)[0];
    }
  }

  return cleanExtractedGapToken(candidate);
}

/**
 * Tách phần văn bản hoàn chỉnh thành đáp án cho từng chỗ trống `{{1}}`, `{{2}}`... trong `cloze_passage`
 * hoặc từng câu `items[]` của `fill_word_bank`.
 */
export function extractAnswerValueForFillWordBankItem(
  payload: FillWordBankPayload,
  blankId: string,
  rawVal: string,
  wordBank: string[]
): string {
  if (payload.variant === 'cloze_passage' && payload.passage) {
    const tokenRe = new RegExp(`\\{\\{${escapeRegExpForParser(blankId)}\\}\\}`);
    const m = payload.passage.match(tokenRe);
    if (m && m.index !== undefined) {
      // Lấy câu chứa `{{blankId}}` hoặc ngữ cảnh ±120 ký tự để làm mẫu đối chiếu
      const rawLeft = payload.passage.slice(0, m.index).replace(/\{\{\d+\}\}/g, ' ');
      const rawRight = payload.passage
        .slice(m.index + m[0].length)
        .replace(/\{\{\d+\}\}/g, ' ');
      const leftSent = rawLeft.split(/[.!?\n]+/).pop() ?? '';
      const rightSent = rawRight.split(/[.!?\n]+/)[0] ?? '';
      const localTemplate = `${leftSent} {{${blankId}}} ${rightSent}`.trim();
      return extractGapAnswerFromTemplate(localTemplate, rawVal, wordBank);
    }
    return resolveCaseInsensitiveChoice(rawVal.trim(), wordBank) ?? rawVal.trim();
  }

  const targetItem = (payload.items ?? []).find((it) => it.id === blankId);
  if (targetItem?.text) {
    return extractGapAnswerFromTemplate(targetItem.text, rawVal, wordBank);
  }
  return resolveCaseInsensitiveChoice(rawVal.trim(), wordBank) ?? rawVal.trim();
}

/**
 * Khi giáo viên dán cả ĐOẠN VĂN hoàn chỉnh cho bài `cloze_passage` (không đánh số hoặc gộp 1 đoạn),
 * đối chiếu lần lượt các mỏ neo tĩnh giữa `{{1}}`, `{{2}}`... để rút đáp án cho mọi ô trống.
 */
function extractClozeAnswersFromContinuousPassage(
  passage: string,
  blankIds: string[],
  continuousText: string,
  wordBank: string[]
): Record<string, string> {
  const out: Record<string, string> = {};
  const parts = passage.split(/(\{\{\d+\}\})/g);
  const full = normalizeQuotes(stripMarkdownBoldItalic(continuousText)).trim();
  if (!full) return out;

  let cursor = 0;
  for (let i = 0; i < parts.length; i += 1) {
    const m = parts[i].match(/^\{\{(\d+)\}\}$/);
    if (!m) continue;
    const blankId = m[1];
    if (blankIds.length > 0 && !blankIds.includes(blankId)) continue;

    const leftStatic = parts[i - 1] ?? '';
    const rightStatic = parts[i + 1] ?? '';
    const leftWords = tokenizeWordsForSimilarity(leftStatic);
    const rightWords = tokenizeWordsForSimilarity(rightStatic);

    if (leftWords.length > 0) {
      const leftAnchor = leftWords.slice(-Math.min(4, leftWords.length));
      const lRe = buildFlexiblePhraseRegex(leftAnchor);
      const lm = lRe ? full.slice(cursor).match(lRe) : null;
      if (lm && lm.index !== undefined) {
        const innerOffset = lm[0].toLowerCase().indexOf(lm[1].toLowerCase());
        cursor = cursor + lm.index + (innerOffset >= 0 ? innerOffset : 0) + lm[1].length;
      }
    }

    let endPos = full.length;
    if (rightWords.length > 0) {
      const rightAnchor = rightWords.slice(0, Math.min(4, rightWords.length));
      const rRe = buildFlexiblePhraseRegex(rightAnchor);
      const rm = rRe ? full.slice(cursor).match(rRe) : null;
      if (rm && rm.index !== undefined) {
        const innerOffset = rm[0].toLowerCase().indexOf(rm[1].toLowerCase());
        endPos = cursor + rm.index + (innerOffset >= 0 ? innerOffset : 0);
      }
    }

    if (endPos > cursor) {
      const extracted = cleanExtractedGapToken(full.slice(cursor, endPos));
      if (extracted) {
        out[blankId] = resolveCaseInsensitiveChoice(extracted, wordBank) ?? extracted;
        cursor = endPos;
      }
    }
  }
  return out;
}

export function resolveInlineChoiceFromInput(
  item: InlineChoicePayload['items'][number],
  rawVal: string
): string | null {
  const cleanVal = cleanExtractedGapToken(normalizeQuotes(stripMarkdownBoldItalic(rawVal)));
  if (!cleanVal) return null;

  const direct = resolveCaseInsensitiveChoice(cleanVal, item.options);
  if (direct) return direct;

  const vLow = cleanVal.toLowerCase();
  if (vLow === 'a' || vLow === '1') return item.options[0];
  if (vLow === 'b' || vLow === '2') return item.options[1];

  // Thử tách cụm trong {{opt1|opt2}} từ câu hoàn chỉnh
  const gapCandidate = extractGapAnswerFromTemplate(
    item.template.replace(/\{\{[^}]+\}\}/, '_____'),
    cleanVal,
    item.options
  );
  const matchedGap = resolveCaseInsensitiveChoice(gapCandidate, item.options);
  if (matchedGap) return matchedGap;

  // Kiểm tra lựa chọn nào xuất hiện trong câu hoàn chỉnh (tránh khớp nhầm nếu cả 2 cùng xuất hiện)
  const sentNorm = ` ${normalizeMatchToken(cleanVal)} `;
  const matchingOpts = item.options.filter((opt) => {
    const optNorm = normalizeMatchToken(opt);
    return optNorm.length > 0 && sentNorm.includes(` ${optNorm} `);
  });
  if (matchingOpts.length === 1) return matchingOpts[0];

  return null;
}

function resolveMultipleChoiceOptionFromText(
  item: MultipleChoicePayload['items'][number] | undefined,
  rawVal: string
): string | null {
  const valNorm = cleanExtractedGapToken(normalizeQuotes(stripMarkdownBoldItalic(rawVal)));
  if (!valNorm) return null;
  const valLow = valNorm.toLowerCase();

  if (item) {
    const exact = item.options.find(
      (o) =>
        o.id.toLowerCase() === valLow ||
        o.text.trim().toLowerCase() === valLow ||
        cleanExtractedGapToken(o.text).toLowerCase() === valLow
    );
    if (exact) return exact.id;
  }

  if (/^[a-f]$/i.test(valLow)) {
    return valLow;
  }

  if (item && item.options.length > 0) {
    const scored = item.options
      .map((o) => ({
        id: o.id,
        score: scoreSentenceTokenOverlap(valNorm, o.text),
      }))
      .toSorted((a, b) => b.score - a.score);
    const best = scored[0];
    const second = scored[1];
    if (best && best.score >= 0.5 && (!second || best.score - second.score >= 0.15)) {
      return best.id;
    }
  }

  return null;
}

function resolveMatchingRightValue(
  rawRight: string,
  leftText: string | undefined,
  rights: MatchingPayload['right_items']
): string | null {
  let clean = cleanExtractedGapToken(normalizeQuotes(stripMarkdownBoldItalic(rawRight)));
  if (!clean) return null;

  // Nếu dán cả vế trái + nối (VD: "earl - a nobleman in medieval England"), cắt vế trái ở đầu
  if (leftText) {
    const leftPrefixRe = new RegExp(
      `^${escapeRegExpForParser(leftText.trim())}\\s*(?:[-–—:=→]|means?|is)?\\s*`,
      'i'
    );
    const stripped = clean.replace(leftPrefixRe, '').trim();
    if (stripped) clean = stripped;
  }

  const low = clean.toLowerCase();
  const exact = rights.find(
    (r) =>
      r.id.toLowerCase() === low ||
      r.text.trim().toLowerCase() === low ||
      cleanExtractedGapToken(r.text).toLowerCase() === low
  );
  if (exact) return exact.id;

  if (/^[a-z]$/i.test(low)) return low;

  if (rights.length > 0) {
    const scored = rights
      .map((r) => ({
        id: r.id,
        score: scoreSentenceTokenOverlap(clean, r.text),
      }))
      .toSorted((a, b) => b.score - a.score);
    const best = scored[0];
    const second = scored[1];
    if (best && best.score >= 0.5 && (!second || best.score - second.score >= 0.15)) {
      return best.id;
    }
  }

  return clean;
}

function matchOrderingTargets(
  inputs: string[],
  items: OrderingPayload['items']
): string[] {
  const used = new Set<string>();
  const out: string[] = [];

  for (const rawTok of inputs) {
    const tokClean = cleanExtractedGapToken(normalizeQuotes(stripMarkdownBoldItalic(rawTok)));
    const low = tokClean.toLowerCase();
    if (!low) continue;

    const direct = items.find(
      (it) =>
        !used.has(it.id) &&
        (it.id.toLowerCase() === low ||
          (it.label ?? '').trim().toLowerCase() === low ||
          cleanExtractedGapToken(it.text).toLowerCase() === low)
    );
    if (direct) {
      used.add(direct.id);
      out.push(direct.id);
      continue;
    }

    const best = items
      .filter((it) => !used.has(it.id))
      .map((it) => ({
        id: it.id,
        score: scoreSentenceTokenOverlap(tokClean, it.text),
      }))
      .toSorted((a, b) => b.score - a.score)[0];

    if (best && best.score >= 0.45) {
      used.add(best.id);
      out.push(best.id);
    } else if (/^[a-z0-9]{1,3}$/i.test(low)) {
      out.push(low);
    }
  }
  return out;
}

function resolveTargetIdByNumberOrIndex<T extends { id: string }>(
  items: T[],
  numOrKey: string | undefined,
  sequentialIdx: number
): T | undefined {
  if (numOrKey) {
    const exact = items.find((it) => it.id === numOrKey);
    if (exact) return exact;
    const oneBasedIdx = Number(numOrKey) - 1;
    if (Number.isInteger(oneBasedIdx) && oneBasedIdx >= 0 && oneBasedIdx < items.length) {
      return items[oneBasedIdx];
    }
  }
  return items[sequentialIdx];
}

/**
 * Phân tích danh sách đáp án dán hàng loạt cho MỘT bài tập cụ thể trong ReadingActivityEditorModal.
 * Hỗ trợ tất cả các dạng bài: `multiple_choice`, `true_false`, `multi_select`, `fill_word_bank`,
 * `matching`, `ordering`, `inline_choice`, `short_answer`, `text_highlight` (DECODE & Word Search).
 */
export function parseActivityBulkAnswerKey(params: {
  activityType: ReadingActivityType;
  rawText: string;
  payload: ReadingActivityPayload;
  currentAnswerKey?: ReadingAnswerKey;
  currentExplanations?: Record<string, string>;
}): ParsedSingleActivityBulkAnswerKeyResult | null {
  const { activityType, rawText, payload, currentAnswerKey, currentExplanations } = params;
  const raw = normalizeQuotes(String(rawText ?? '')).replace(/\r\n?/g, '\n').trim();
  if (!raw) return null;

  const rawLines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
  const expanded = expandCompactAnswerLines(rawLines).filter(
    (l) => !/^(?:possible|suggested|sample|example)\s+answers?\s*:?$/i.test(stripMarkdownBoldItalic(l)) &&
      !/^example\s*[:\-]/i.test(stripMarkdownBoldItalic(l))
  );
  if (expanded.length === 0) return null;

  // Bỏ Câu 0 nếu có ít nhất 1 câu khác 0
  const hasNonZero = expanded.some((l) => {
    const p = parseNumberedLine(l);
    return !p || p.number !== '0';
  });
  const lines = hasNonZero
    ? expanded.filter((l) => {
        const p = parseNumberedLine(l);
        return !(p && p.number === '0');
      })
    : expanded;
  if (lines.length === 0) return null;

  // 1. MULTIPLE CHOICE
  if (activityType === 'multiple_choice') {
    const items = ((payload as MultipleChoicePayload)?.items ?? []);
    const baseKey =
      currentAnswerKey && !Array.isArray(currentAnswerKey)
        ? { ...(currentAnswerKey as Record<string, string>) }
        : {};
    const nextExpl = { ...(currentExplanations ?? {}) };
    let matchedCount = 0;

    // Compact sequence like "A B C D" or "A, B, C, D" or "ABCD"
    const cleanOne = lines.length === 1 ? stripMarkdownBoldItalic(lines[0]).trim() : '';
    const tokensOnly = cleanOne
      ? /^[a-z]{2,20}$/i.test(cleanOne)
        ? cleanOne.split('')
        : cleanOne
            .split(/[\s,;]+/)
            .map((t) => t.trim())
            .filter(Boolean)
      : [];

    if (
      lines.length === 1 &&
      tokensOnly.length >= 2 &&
      tokensOnly.every((t) => /^[a-f]$/i.test(t))
    ) {
      tokensOnly.forEach((tok, idx) => {
        const item = items[idx];
        const targetId = item?.id ?? String(idx + 1);
        const low = tok.toLowerCase();
        const opt = item?.options.find((o) => o.id.toLowerCase() === low);
        baseKey[targetId] = opt?.id ?? low;
        matchedCount += 1;
      });
    } else {
      lines.forEach((line, idx) => {
        const parsedNum = parseNumberedLine(line);
        const { value: rawVal, explanation } = splitValueAndExplanation(
          parsedNum ? parsedNum.value : stripMarkdownBoldItalic(line)
        );
        const valNorm = rawVal.replace(/^[([*]+|[)\].:*]+$/g, '').trim();
        if (!valNorm) return;

        const targetItem = resolveTargetIdByNumberOrIndex(items, parsedNum?.number, idx);
        const targetId = targetItem?.id ?? parsedNum?.number ?? String(idx + 1);
        const resolvedOpt = resolveMultipleChoiceOptionFromText(targetItem, valNorm);
        if (resolvedOpt) {
          baseKey[targetId] = resolvedOpt;
          matchedCount += 1;
        } else if (items.length === 0) {
          return;
        }
        if (explanation) {
          nextExpl[targetId] = explanation;
        }
      });
    }

    if (matchedCount === 0) return null;
    return {
      answerKey: baseKey,
      itemExplanations: nextExpl,
      matchedCount,
      totalTargetCount: items.length || matchedCount,
      summaryLabel: `${matchedCount} đáp án Trắc nghiệm`,
    };
  }

  // 2. TRUE / FALSE
  if (activityType === 'true_false') {
    const items = ((payload as TrueFalsePayload)?.items ?? []);
    const baseKey: Record<string, boolean> =
      currentAnswerKey && !Array.isArray(currentAnswerKey)
        ? Object.fromEntries(
            Object.entries(currentAnswerKey as Record<string, unknown>).map(([k, v]) => [
              k,
              Boolean(v),
            ])
          )
        : {};
    const nextExpl = { ...(currentExplanations ?? {}) };
    let matchedCount = 0;

    // Compact sequence: "T F T T" or "true, false, true"
    const cleanOne = lines.length === 1 ? stripMarkdownBoldItalic(lines[0]).trim() : '';
    const tfToks = cleanOne
      ? /^[tf]{2,30}$/i.test(cleanOne)
        ? cleanOne.split('')
        : cleanOne
            .split(/[\s,;]+/)
            .map((t) => t.trim())
            .filter(Boolean)
      : [];

    if (
      lines.length === 1 &&
      tfToks.length >= 2 &&
      tfToks.every((t) => /^(?:t|f|true|false|đúng|sai)$/i.test(t))
    ) {
      tfToks.forEach((tok, idx) => {
        const item = items[idx];
        const targetId = item?.id ?? String(idx + 1);
        baseKey[targetId] = /^(?:t|true|đúng)$/i.test(tok);
        matchedCount += 1;
      });
    } else {
      lines.forEach((line, idx) => {
        const tf = parseTrueFalseAnswerLine(line);
        if (tf) {
          const item = resolveTargetIdByNumberOrIndex(items, tf.number, idx);
          const targetId = item?.id ?? tf.number;
          baseKey[targetId] = tf.value;
          if (tf.explanation) nextExpl[targetId] = tf.explanation;
          matchedCount += 1;
          return;
        }
        const { value: rawVal, explanation } = splitValueAndExplanation(
          stripMarkdownBoldItalic(line)
        );
        if (/^(?:t|true|đúng|f|false|sai)$/i.test(rawVal)) {
          const item = items[idx];
          const targetId = item?.id ?? String(idx + 1);
          baseKey[targetId] = /^(?:t|true|đúng)$/i.test(rawVal);
          if (explanation) nextExpl[targetId] = explanation;
          matchedCount += 1;
        }
      });
    }

    if (matchedCount === 0) return null;
    return {
      answerKey: baseKey,
      itemExplanations: nextExpl,
      matchedCount,
      totalTargetCount: items.length || matchedCount,
      summaryLabel: `${matchedCount} đáp án True/False`,
    };
  }

  // 3. MULTI SELECT
  if (activityType === 'multi_select') {
    const items = ((payload as MultiSelectPayload)?.items ?? []);
    const selectedIds: string[] = [];

    for (const line of lines) {
      const prose = parseProseSelectedNumbers(line);
      if (prose) {
        prose.forEach((n) => {
          const target = resolveTargetIdByNumberOrIndex(items, String(n), n - 1);
          selectedIds.push(target?.id ?? String(n));
        });
        continue;
      }

      const clean = stripMarkdownBoldItalic(line).trim();
      const checkM = clean.match(
        /^(\d{1,2})\s*[.):\-]?\s*(?:\[\s*(x|✓|✔)\s*\]|\(?\s*(true|t|✓|đúng)\s*\)?)$/i
      );
      if (checkM) {
        const n = Number(checkM[1]);
        const target = resolveTargetIdByNumberOrIndex(items, checkM[1], n - 1);
        selectedIds.push(target?.id ?? checkM[1]);
        continue;
      }
      if (/^\d{1,2}(?:[\s,;]+\d{1,2})+$/.test(clean) || (lines.length === 1 && /^\d{1,2}$/.test(clean))) {
        clean
          .split(/[\s,;]+/)
          .map((t) => Number(t.trim()))
          .filter((n) => Number.isInteger(n) && n > 0)
          .forEach((n) => {
            const target = resolveTargetIdByNumberOrIndex(items, String(n), n - 1);
            selectedIds.push(target?.id ?? String(n));
          });
      }
    }

    const uniqueIds = Array.from(new Set(selectedIds));
    if (uniqueIds.length === 0) return null;
    return {
      answerKey: uniqueIds,
      matchedCount: uniqueIds.length,
      totalTargetCount: items.length || uniqueIds.length,
      summaryLabel: `${uniqueIds.length} lựa chọn đúng`,
    };
  }

  // 4. FILL WORD BANK (sentence_list | replace_underlined | cloze_passage — hỗ trợ dán cả câu / cả đoạn)
  if (activityType === 'fill_word_bank') {
    const p = (payload as FillWordBankPayload) ?? { variant: 'sentence_list', reusable: false, word_bank: [] };
    const blankIds =
      p.variant === 'cloze_passage'
        ? (p.blank_ids ?? [])
        : (p.items ?? []).map((it) => it.id);
    const bank = p.word_bank ?? [];
    const baseKey =
      currentAnswerKey && !Array.isArray(currentAnswerKey)
        ? { ...(currentAnswerKey as Record<string, string>) }
        : {};
    let matchedCount = 0;

    // Nếu là cloze_passage và giáo viên dán đoạn văn hoàn chỉnh không đánh số -> đối chiếu neo tĩnh
    const isNumberedList = lines.some((l) => Boolean(parseNumberedLine(l)));
    if (
      p.variant === 'cloze_passage' &&
      p.passage &&
      !isNumberedList &&
      (lines.length > 1 || (lines.length === 1 && !/[,;|]/.test(lines[0])))
    ) {
      const continuousExtracted = extractClozeAnswersFromContinuousPassage(
        p.passage,
        blankIds,
        lines.join(' '),
        bank
      );
      for (const [k, v] of Object.entries(continuousExtracted)) {
        baseKey[k] = v;
        matchedCount += 1;
      }
      if (matchedCount > 0) {
        return {
          answerKey: baseKey,
          matchedCount,
          totalTargetCount: blankIds.length || matchedCount,
          summaryLabel: `${matchedCount} đáp án điền từ`,
        };
      }
    }

    // Single comma-separated unnumbered list when lines.length === 1 and no numbering
    const cleanOne = lines.length === 1 ? stripMarkdownBoldItalic(lines[0]).trim() : '';
    if (!isNumberedList && lines.length === 1 && /[,;|]/.test(cleanOne)) {
      cleanOne
        .split(/\s*[,;|]\s*/)
        .map((w) => w.trim())
        .filter(Boolean)
        .forEach((rawToken, idx) => {
          const targetId = blankIds[idx] ?? String(idx + 1);
          baseKey[targetId] = extractAnswerValueForFillWordBankItem(
            p,
            targetId,
            rawToken,
            bank
          );
          matchedCount += 1;
        });
    } else {
      lines.forEach((line, idx) => {
        const parsedNum = parseNumberedLine(line);
        const { value: rawWord } = splitValueAndExplanation(
          parsedNum ? parsedNum.value : stripMarkdownBoldItalic(line)
        );
        const rawCandidate = rawWord.trim();
        if (!rawCandidate) return;

        let targetId: string | undefined;
        if (parsedNum) {
          const exactIdx = blankIds.indexOf(parsedNum.number);
          const oneBasedIdx = Number(parsedNum.number) - 1;
          targetId =
            exactIdx >= 0
              ? blankIds[exactIdx]
              : Number.isInteger(oneBasedIdx) && oneBasedIdx >= 0 && oneBasedIdx < blankIds.length
                ? blankIds[oneBasedIdx]
                : parsedNum.number;
        } else if (p.variant !== 'cloze_passage' && (p.items?.length ?? 0) > 0) {
          // Nếu dán câu không đánh số -> tìm câu có khung giống nhất (hoặc theo thứ tự idx)
          const candItems = p.items ?? [];
          const bestItem = candItems
            .map((it) => ({
              id: it.id,
              score: scoreSentenceTokenOverlap(
                rawCandidate,
                it.text.replace(/<u>.*?<\/u>|\{\{\d+\}\}|_{2,}|\.{3,}/gi, ' ')
              ),
            }))
            .toSorted((a, b) => b.score - a.score)[0];
          targetId =
            bestItem && bestItem.score >= 0.45
              ? bestItem.id
              : blankIds[idx] ?? String(idx + 1);
        } else {
          targetId = blankIds[idx] ?? String(idx + 1);
        }

        const resolvedTargetId = targetId ?? String(idx + 1);
        baseKey[resolvedTargetId] = extractAnswerValueForFillWordBankItem(
          p,
          resolvedTargetId,
          rawCandidate,
          bank
        );
        matchedCount += 1;
      });
    }

    if (matchedCount === 0) return null;
    return {
      answerKey: baseKey,
      matchedCount,
      totalTargetCount: blankIds.length || matchedCount,
      summaryLabel: `${matchedCount} đáp án điền từ`,
    };
  }

  // 5. MATCHING
  if (activityType === 'matching') {
    const p = (payload as MatchingPayload) ?? { left_items: [], right_items: [] };
    const lefts = p.left_items ?? [];
    const rights = p.right_items ?? [];
    const baseKey =
      currentAnswerKey && !Array.isArray(currentAnswerKey)
        ? { ...(currentAnswerKey as Record<string, string>) }
        : {};
    let matchedCount = 0;

    const cleanOne = lines.length === 1 ? stripMarkdownBoldItalic(lines[0]).trim() : '';
    const isNumberedList = lines.some((l) => Boolean(parseNumberedLine(l)));
    const compactToks =
      !isNumberedList && lines.length === 1 && /[\s,;]+/.test(cleanOne)
        ? cleanOne
            .split(/[\s,;]+/)
            .map((t) => t.trim())
            .filter(Boolean)
        : [];

    if (compactToks.length >= 2 && compactToks.every((t) => /^[a-z0-9]{1,3}$/i.test(t))) {
      compactToks.forEach((tok, idx) => {
        const dbLeft = lefts[idx];
        const targetLeftId = dbLeft?.id ?? String(idx + 1);
        const low = tok.toLowerCase();
        const dbRight = rights.find((r) => r.id.toLowerCase() === low);
        baseKey[targetLeftId] = dbRight?.id ?? low;
        matchedCount += 1;
      });
    } else {
      lines.forEach((line, idx) => {
        const parsedNum = parseNumberedLine(line);
        const { value: rawRight } = splitValueAndExplanation(
          parsedNum ? parsedNum.value : stripMarkdownBoldItalic(line)
        );
        const cleanRight = rawRight.trim();
        if (!cleanRight) return;
        const dbLeft = resolveTargetIdByNumberOrIndex(lefts, parsedNum?.number, idx);
        const targetLeftId = dbLeft?.id ?? parsedNum?.number ?? String(idx + 1);
        const matchedRight = resolveMatchingRightValue(cleanRight, dbLeft?.text, rights);
        baseKey[targetLeftId] = matchedRight ?? cleanRight;
        matchedCount += 1;
      });
    }

    if (matchedCount === 0) return null;
    return {
      answerKey: baseKey,
      matchedCount,
      totalTargetCount: lefts.length || matchedCount,
      summaryLabel: `${matchedCount} cặp nối đúng`,
    };
  }

  // 6. ORDERING
  if (activityType === 'ordering') {
    const p = (payload as OrderingPayload) ?? { items: [] };
    const items = p.items ?? [];
    let rawOrderTokens: string[] = [];

    const numberedPairs = lines
      .map((l) => parseNumberedLine(l))
      .filter((x): x is { number: string; value: string } => Boolean(x));

    if (numberedPairs.length >= 2 && numberedPairs.length === lines.length) {
      rawOrderTokens = numberedPairs
        .toSorted((a, b) => Number(a.number) - Number(b.number))
        .map((x) => splitValueAndExplanation(x.value).value);
    } else if (
      lines.every((l) => tokenizeWordsForSimilarity(l).length <= 3) &&
      lines.some((l) => /[,;→>-]/.test(l) || /^[a-z0-9\s]+$/i.test(stripMarkdownBoldItalic(l)))
    ) {
      rawOrderTokens = lines
        .flatMap((l) => stripMarkdownBoldItalic(l).split(/[\s,;→>-]+/))
        .map((t) => t.trim().toLowerCase())
        .filter((t) => /^[a-z0-9]+$/i.test(t));
    } else {
      rawOrderTokens = lines.map((l) => {
        const parsed = parseNumberedLine(l);
        return (parsed ? parsed.value : stripMarkdownBoldItalic(l)).trim();
      });
    }

    if (rawOrderTokens.length === 0) return null;
    const mappedOrder = matchOrderingTargets(rawOrderTokens, items);
    const dedupedOrder = Array.from(new Set(mappedOrder));
    if (dedupedOrder.length === 0) return null;
    return {
      answerKey: dedupedOrder,
      matchedCount: dedupedOrder.length,
      totalTargetCount: items.length || dedupedOrder.length,
      summaryLabel: `Thứ tự ${dedupedOrder.length} mục`,
    };
  }

  // 7. INLINE CHOICE
  if (activityType === 'inline_choice') {
    const p = (payload as InlineChoicePayload) ?? { items: [] };
    const items = p.items ?? [];
    const baseKey =
      currentAnswerKey && !Array.isArray(currentAnswerKey)
        ? { ...(currentAnswerKey as Record<string, string>) }
        : {};
    let matchedCount = 0;

    const cleanOne = lines.length === 1 ? stripMarkdownBoldItalic(lines[0]).trim() : '';
    const isNumberedList = lines.some((l) => Boolean(parseNumberedLine(l)));
    const entries: Array<{ num?: string; val: string }> =
      !isNumberedList && lines.length === 1 && /[,;|]/.test(cleanOne)
        ? cleanOne
            .split(/\s*[,;|]\s*/)
            .map((v) => ({ val: v.trim() }))
            .filter((x) => Boolean(x.val))
        : lines.map((l) => {
            const parsedNum = parseNumberedLine(l);
            const { value } = splitValueAndExplanation(
              parsedNum ? parsedNum.value : stripMarkdownBoldItalic(l)
            );
            return { num: parsedNum?.number, val: value.trim() };
          });

    entries.forEach((entry, idx) => {
      if (!entry.val) return;
      const item = resolveTargetIdByNumberOrIndex(items, entry.num, idx);
      const targetId = item?.id ?? entry.num ?? String(idx + 1);
      const resolved = item ? resolveInlineChoiceFromInput(item, entry.val) : null;
      baseKey[targetId] = resolved ?? entry.val;
      matchedCount += 1;
    });

    if (matchedCount === 0) return null;
    return {
      answerKey: baseKey,
      matchedCount,
      totalTargetCount: items.length || matchedCount,
      summaryLabel: `${matchedCount} đáp án chọn từ`,
    };
  }

  // 8. SHORT ANSWER (Gợi ý đáp án mẫu cho từng câu hỏi mở)
  if (activityType === 'short_answer') {
    const sa = (payload as ShortAnswerPayload) ?? { questions: [] };
    const questions = [...(sa.questions ?? [])];
    if (questions.length === 0) {
      return {
        teacherReference: lines.map((l) => stripMarkdownBoldItalic(l)).join('\n'),
        matchedCount: 1,
        totalTargetCount: 1,
        summaryLabel: 'Ghi chú tham khảo GV',
      };
    }

    let updatedCount = 0;
    const nextQuestions = questions.map((q) => ({ ...q }));
    lines.forEach((line, idx) => {
      const parsedNum = parseNumberedLine(line);
      const cleanVal = (parsedNum ? parsedNum.value : stripMarkdownBoldItalic(line)).trim();
      if (!cleanVal) return;
      let targetIdx = idx;
      if (parsedNum) {
        const byId = nextQuestions.findIndex(
          (q) => q.id === parsedNum.number || q.id === `q${parsedNum.number}`
        );
        if (byId >= 0) targetIdx = byId;
        else if (Number(parsedNum.number) >= 1 && Number(parsedNum.number) <= nextQuestions.length) {
          targetIdx = Number(parsedNum.number) - 1;
        }
      }
      if (targetIdx >= 0 && targetIdx < nextQuestions.length) {
        nextQuestions[targetIdx].sample_answer = cleanVal;
        updatedCount += 1;
      }
    });

    if (updatedCount === 0) return null;
    return {
      updatedPayload: { ...sa, questions: nextQuestions },
      matchedCount: updatedCount,
      totalTargetCount: nextQuestions.length,
      summaryLabel: `${updatedCount} gợi ý đáp án câu mở`,
    };
  }

  // 9. TEXT HIGHLIGHT (DECODE & Word Search)
  if (activityType === 'text_highlight') {
    const th = (payload as TextHighlightPayload) ?? { text: '' };
    if (th.variant === 'word_search') {
      const words = lines
        .flatMap((l) => {
          const parsed = parseNumberedLine(l);
          const body = parsed ? parsed.value : stripMarkdownBoldItalic(l);
          return body.includes('|') ? [body] : body.split(/\s*[,;]+\s*/);
        })
        .map((entry) => {
          const [wPart, ...hintParts] = entry.split('|');
          const word = (wPart ?? '').trim();
          const hint = hintParts.join('|').trim();
          return word ? { word, ...(hint ? { hint } : {}) } : null;
        })
        .filter((x): x is { word: string; hint?: string } => Boolean(x));

      if (words.length === 0) return null;
      const built = buildReadingWordSearchPayload(
        words,
        th.target_hint || 'Find the hidden vocabulary words.',
        `${Date.now()}`
      );
      return {
        updatedPayload: built.payload,
        answerKey: built.answerKey,
        matchedCount: words.length,
        totalTargetCount: words.length,
        summaryLabel: `${words.length} từ khóa Word Search`,
      };
    }

    const passageTokens = tokenizeHighlightPassage(th.text ?? '');
    if (passageTokens.length === 0) return null;
    const rawTargets = lines
      .flatMap((l) => {
        const parsed = parseNumberedLine(l);
        const body = parsed ? parsed.value : stripMarkdownBoldItalic(l);
        return body.split(/\s*[,;|]+\s*/);
      })
      .map((t) => t.trim())
      .filter(Boolean);

    const matchedIndices = new Set<string>();
    const allNumeric = rawTargets.length > 0 && rawTargets.every((t) => /^\d+$/.test(t));
    if (allNumeric) {
      for (const idxStr of rawTargets) {
        const n = Number(idxStr);
        if (n >= 0 && n < passageTokens.length) matchedIndices.add(String(n));
      }
    } else {
      const targetWordSet = new Set(
        rawTargets.map((w) => w.toLowerCase().replace(/^[."'(]+|[."'!?,)]+$/g, ''))
      );
      for (const tok of passageTokens) {
        if (targetWordSet.has(tok.wordCore.toLowerCase())) {
          matchedIndices.add(String(tok.index));
        }
      }
    }

    const arr = Array.from(matchedIndices).sort((a, b) => Number(a) - Number(b));
    if (arr.length === 0) return null;
    return {
      answerKey: arr,
      matchedCount: arr.length,
      totalTargetCount: passageTokens.length,
      summaryLabel: `${arr.length} vị trí tô sáng DECODE`,
    };
  }

  return null;
}
