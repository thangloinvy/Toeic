import type {
  ReadingActivityRecord,
  ReadingSectionRecord,
  ShortAnswerPayload,
  TrueFalsePayload,
} from '../types/reading';
import { extractBase64ImagesFromMarkdown } from './readingBase64MediaOptimizer';
import {
  matchParsedAnswerKeysToBook,
  parseReadingBulkAnswerKey,
  remapParsedAnswerKeyForActivity,
  type ParsedAnswerKeyBlock,
} from './readingBulkAnswerKeyParser';
import {
  parseReadingBulkInput,
  type ParsedReadingActivityDraft,
  type ParsedReadingSectionDraft,
  type SectionPedagogicalIntent,
} from './readingBulkParser';
import type { MinerUImageAsset } from './readingMinerUImporter';

export interface SmartOrganizeOptions {
  skipMetadata: boolean;
  autoReorderBackActivities: boolean;
  trimExercisesFromStory: boolean;
}

export interface SmartOrganizeSummary {
  totalSections: number;
  storyCount: number;
  exerciseCount: number;
  readOnlyCount: number;
  skippedMetadataCount: number;
  reorderedOrPairedCount: number;
  trimmedStoryCount: number;
  isBackLoadedBook?: boolean;
}

function normalizePathSafe(raw: string): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
    .replace(/[#?].*$/, '');
  try {
    return decodeURIComponent(cleaned).toLowerCase();
  } catch {
    return cleaned.toLowerCase();
  }
}

function countPlainWords(markdown: string): number {
  const cleaned = String(markdown ?? '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<(?:sup|sub)\b[^>]*>[\s\S]*?<\/(?:sup|sub)>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`~>|\\-]+/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned
    .split(/\s+/)
    .filter((w) => /[a-zA-Z0-9\u00C0-\u024F\u1E00-\u1EFF]/.test(w)).length;
}

function normalizeTitle(title: string): string {
  return String(title ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const AUTHOR_OR_PUBLISHER_TITLE_RE =
  /^(?:thông tin (?:đầu|cuối) sách|thông tin xuất bản|nhà xuất bản|bản quyền|mục lục|about\s+the\s+author|the\s+author|author(?:\s+biography)?|biography|về\s+tác\s+giả|tác\s+giả|tiểu\s+sử\s+tác\s+giả|copyright|contents|table of contents|credits|acknowledgments?|imprint|in this (?:reader|book)|about this book|about the series|series editor|audio tracks?|publisher|published by|oxford university press|oxford bookworms|penguin readers|dominoes|pearson|macmillan|cambridge|black cat|eli readers|stage\s+\d+\s+(?:catalogue|list|titles))\b/i;

const AUTHOR_OR_PUBLISHER_SUFFIX_RE =
  /(?:\babout\s+the\s+author|\bpublished\s+by|\bcopyright\b|\ball\s+rights\s+reserved)\s*$/i;

const PUBLISHER_OR_COPYRIGHT_CONTENT_RE =
  /(?:\bISBN[\s:-]*[\dX-]{8,}|\ball rights reserved\b|\bfirst published\s+(?:in|by)\b|\bprinted in\s+[a-z]+\b|©\s*(?:19|20)\d{2}|\bno part of this publication\b|\boxford university press\b|www\.(?:oup\.com|pearson|penguinreaders|cambridge\.org))/i;

const AUTHOR_BIO_CONTENT_RE =
  /(?:\b(?:was|were)\s+born\s+in\s+\d{4}\b|\b(?:wrote|has\s+written|published)\s+(?:many|several|more than|over)?\s*(?:books|novels|stories)\b|\bis\s+the\s+author\s+of\b)/i;

/**
 * Nhận diện các mục Giới thiệu đầu sách / Nhân vật (KHÔNG bao gồm Glossary / Grammar)
 * để đảm bảo chúng luôn đứng đầu mục lục học sinh trước các bài tập & chương truyện.
 */
export function isFrontIntroReferenceTitle(title: string): boolean {
  const low = normalizeTitle(title).toLowerCase();
  if (
    /^(?:glossary|word\s*list|key\s+vocabulary|grammar(?:\s+and\s+structures)?|syllabus)\b/i.test(
      low
    )
  ) {
    return false;
  }
  return (
    /^(?:book\s*brief|people\s+in\s+the\s+story|who'?s\s+who|(?:the\s+)?(?:main\s+)?characters|character\s+list|giới\s+thiệu\s+nhân\s+vật|introduction|about\s+the\s+story|map|timeline)\b/i.test(
      low
    ) ||
    (/(?:book\s*brief|people\s+in\s+the\s+story|(?:the\s+)?(?:main\s+)?characters|giới\s+thiệu\s+nhân\s+vật)\s*$/i.test(
      low
    ) &&
      low.length <= 90)
  );
}

export function classifySectionPedagogicalIntent(
  sec: Pick<
    ParsedReadingSectionDraft,
    'title' | 'category' | 'sectionRole' | 'content_markdown' | 'activities'
  >
): SectionPedagogicalIntent {
  const title = normalizeTitle(sec.title);
  const low = title.toLowerCase();
  const body = String(sec.content_markdown ?? '');
  const proseWords = countPlainWords(body);

  // 1. Metadata / Copyright / Publisher / Author Biography -> tự động BỎ QUA (0 bài tập)
  if (
    sec.sectionRole === 'front_matter' ||
    sec.sectionRole === 'back_matter' ||
    AUTHOR_OR_PUBLISHER_TITLE_RE.test(low) ||
    AUTHOR_OR_PUBLISHER_SUFFIX_RE.test(low)
  ) {
    return 'metadata_skip';
  }

  // Content-signature check for OCR/untitled publisher, copyright, or short author bio pages
  const isExplicitStoryOrExercise =
    /^(?:chapter|part|unit|lesson|story|section)\s+\d+/i.test(low) ||
    /^(?:before\s+(?:you\s+)?read|think ahead|activities|exercises?|chapter\s*\d*\s*check|test)/i.test(
      low
    );

  if (!isExplicitStoryOrExercise && proseWords <= 240) {
    if (PUBLISHER_OR_COPYRIGHT_CONTENT_RE.test(body)) {
      return 'metadata_skip';
    }
    if (
      proseWords <= 180 &&
      /(?:author|writer|illustrator|biographer)/i.test(low) &&
      AUTHOR_BIO_CONTENT_RE.test(body)
    ) {
      return 'metadata_skip';
    }
  }

  // 2. Read-only reference: Book brief, Characters / People in the story, Map, Timeline, Syllabus, pure Glossary
  if (
    sec.sectionRole === 'intro' ||
    sec.sectionRole === 'grammar' ||
    /^(?:book\s*brief|people\s+in\s+the\s+story|who'?s\s+who|(?:the\s+)?(?:main\s+)?characters|character\s+list|introduction|about\s+the\s+story|map|timeline|syllabus|grammar\s+and\s+structures)\b/i.test(
      low
    ) ||
    (/(?:book\s*brief|people\s+in\s+the\s+story)\s*$/i.test(low) &&
      low.length <= 90)
  ) {
    return 'read_only_reference';
  }

  if (
    (sec.sectionRole === 'vocabulary' ||
      /^(?:glossary|word\s*list|key\s+vocabulary)\b/i.test(low)) &&
    !/\b(?:exercises?|activities|practice)\b/i.test(low) &&
    sec.activities.length === 0
  ) {
    // Glossary with only definitions (no numbered exercise rubrics or Word Square) is read-only
    const hasInteractivePrompt =
      /(?:^|\n)\s*(?:\*\*|#{1,4}\s*)?(?:\d{1,2}[.)]?\s+[A-Za-z]|Complete|Choose|Match|Circle|Tick|WORD\s*SQUARE|WORD\s*SEARCH)/im.test(
        body
      ) ||
      (/(?:^|\n)\s*\d{1,2}\s+[A-Za-z]/m.test(body) &&
        /(?:^|\n)\s*[A-Ha-h]\s+[A-Za-z]/m.test(body));
    if (!hasInteractivePrompt) {
      return 'read_only_reference';
    }
  }

  if (
    sec.sectionRole === 'activity' ||
    /^(?:before\s+(?:you\s+)?read(?:ing)?|think\s+ahead|beyond\s+the\s+story|pre-?reading|while[\s-]+reading|after[\s-]+reading|activities|exercises?|chapter\s*\d*\s*check|understanding\s+the\s+text|test(?:\s+yourself)?|exit\s+test|final\s+test|review\s+test|projects?|discussion|focus\s+on\s+(?:vocabulary|language)|comprehension|quiz)\b/i.test(
      low
    ) ||
    /\b(?:chapter|part|unit)\s+\d+\s*(?:check|activities|exercises|quiz)\b/i.test(
      low
    ) ||
    /\b(?:activities|exercises)\s+(?:for|on)\s+(?:chapter|chapters|part)\b/i.test(
      low
    )
  ) {
    return 'exercise_block';
  }

  if (
    sec.sectionRole === 'story' ||
    sec.sectionRole === 'dossier' ||
    /^(?:chapter|part|unit|lesson|story|section)\s+(?:\d+|[ivxlcdm]+\b|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i.test(
      low
    ) ||
    /^(?:prologue|epilogue|focus\s+on\b|dossier\b)/i.test(low)
  ) {
    return 'story_chapter';
  }

  if (proseWords < 55 && sec.activities.length > 0) {
    return 'exercise_block';
  }
  return 'story_chapter';
}

const INLINE_EXERCISE_HEADING_RE =
  /^(?:#{1,4}\s+|\*\*\s*)(?:Chapter\s*\d*\s*Check|Activities|Exercises?|Reading\s+Comprehension|Comprehension|After[\s-]+Reading(?:\s+Activities)?|While[\s-]+Reading(?:\s+Activities)?|Focus\s+on\s+(?:Vocabulary|Language)|Vocabulary\s+Check|Grammar\s+Check)\b[^\n]*$/im;

export function detectSectionHasExercises(
  sec: Pick<
    ParsedReadingSectionDraft,
    'title' | 'activities' | 'content_markdown' | 'aiSourceMarkdown'
  >,
  intent: SectionPedagogicalIntent
): boolean {
  if (intent === 'metadata_skip' || intent === 'read_only_reference') {
    return false;
  }
  if (intent === 'exercise_block') return true;
  if (sec.activities.length > 0 || Boolean(sec.aiSourceMarkdown?.trim())) {
    return true;
  }
  const md = sec.content_markdown ?? '';
  if (INLINE_EXERCISE_HEADING_RE.test(md)) return true;
  if (/(?:^|\n)\s*\*\*?\s*\d+\s+[A-Z][^?\n]*\?\s*(?:\*\*?)?(?:\n|$)/m.test(md)) {
    return true;
  }
  return false;
}

const NUMBER_WORDS: Record<string, number> = {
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
  eleven: 11,
  twelve: 12,
};

const ROMAN_VALUES: Record<string, number> = {
  i: 1,
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
  x: 10,
  xi: 11,
  xii: 12,
};

function parseChapterNumberToken(raw: string): number | null {
  const low = raw.trim().toLowerCase();
  if (/^\d+$/.test(low)) return Number(low);
  if (NUMBER_WORDS[low] !== undefined) return NUMBER_WORDS[low];
  if (ROMAN_VALUES[low] !== undefined) return ROMAN_VALUES[low];
  return null;
}

export function extractReferencedChapterNumbers(title: string): number[] {
  const clean = normalizeTitle(title);
  const nums = new Set<number>();

  // Range: "Chapters 1-2", "Chapters 1–3", "Chapters 3 and 4", "Chapters 1 & 2", "While Reading: Chapters 1 and 2"
  const rangeRe =
    /\b(?:chapters?|parts?|units?)\s+(\d+)(?:\s*(?:[-–—,]|and|&)\s*(\d+))+/gi;
  let rm: RegExpExecArray | null;
  while ((rm = rangeRe.exec(clean)) !== null) {
    const seg = rm[0];
    const sepDash = seg.match(/(\d+)\s*[-–—]\s*(\d+)/);
    if (sepDash) {
      const a = Number(sepDash[1]);
      const b = Number(sepDash[2]);
      if (a > 0 && b >= a && b - a <= 20) {
        for (let k = a; k <= b; k++) nums.add(k);
        continue;
      }
    }
    for (const d of seg.matchAll(/\d+/g)) {
      const v = Number(d[0]);
      if (v > 0) nums.add(v);
    }
  }

  // Single chapter number / word / roman
  const singleRe =
    /\b(?:chapter|part|unit)\s+(\d+|[ivxlcdm]+\b|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/gi;
  let sm: RegExpExecArray | null;
  while ((sm = singleRe.exec(clean)) !== null) {
    const val = parseChapterNumberToken(sm[1]);
    if (val !== null && val > 0) nums.add(val);
  }

  return Array.from(nums).sort((a, b) => a - b);
}

/**
 * Tách khối Answer Key ở cuối file Markdown (nếu nằm chung với truyện)
 * để KHÔNG nhập thành chương cho học sinh xem, mà dùng tự khớp đáp án.
 */
export function extractTrailingAnswerKeyFromMarkdown(markdown: string): {
  contentMarkdown: string;
  answerKeyMarkdown: string | null;
} {
  const raw = String(markdown ?? '');
  if (!raw.trim()) return { contentMarkdown: raw, answerKeyMarkdown: null };

  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const minStartLine = Math.floor(lines.length * 0.35);

  for (let i = minStartLine; i < lines.length; i++) {
    const line = lines[i].trim();
    if (
      /^#{1,2}\s+(?:Answer\s+Keys?|Key(?:\s+to\s+(?:the\s+)?(?:Exercises|Activities|Questions))?|Answers(?:\s+to\s+the\s+Activities)?)\s*:?\s*$/i.test(
        line
      )
    ) {
      const rest = lines.slice(i).join('\n').trim();
      if (countPlainWords(rest) >= 8) {
        return {
          contentMarkdown: lines.slice(0, i).join('\n').trim(),
          answerKeyMarkdown: rest,
        };
      }
    }
  }

  return { contentMarkdown: raw, answerKeyMarkdown: null };
}

/**
 * Cắt phần bài tập dính liền ở cuối một chương truyện (cột Trái chỉ giữ truyện, tranh và footnote).
 * Lưu lại toàn văn gốc và đoạn bài tập đã cắt để phục vụ AI extract + khôi phục tức thì.
 */
export function stripInlineExercisesFromStoryMarkdown(markdown: string): {
  cleanedStoryMarkdown: string;
  strippedExerciseMarkdown: string | null;
  wasTrimmed: boolean;
} {
  const raw = String(markdown ?? '').replace(/\r\n/g, '\n');
  if (!raw.trim()) {
    return {
      cleanedStoryMarkdown: raw,
      strippedExerciseMarkdown: null,
      wasTrimmed: false,
    };
  }

  const lines = raw.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;

    const isInlineHeading =
      /^(?:#{1,4}\s+|\*\*\s*)(?:Chapter\s*\d*\s*Check|Activities|Exercises?|Reading\s+Comprehension|Comprehension|While[\s-]+Reading(?:\s+Activities)?|After[\s-]+Reading(?:\s+Activities)?|Focus\s+on\s+(?:Vocabulary|Language)|Vocabulary\s+Practice|Grammar\s+Practice)\b/i.test(
        trimmed
      );
    if (!isInlineHeading) continue;

    const beforeText = lines.slice(0, i).join('\n').trim();
    const afterText = lines.slice(i).join('\n').trim();
    if (countPlainWords(beforeText) >= 40 && countPlainWords(afterText) >= 8) {
      return {
        cleanedStoryMarkdown: beforeText,
        strippedExerciseMarkdown: afterText,
        wasTrimmed: true,
      };
    }
  }

  return {
    cleanedStoryMarkdown: raw,
    strippedExerciseMarkdown: null,
    wasTrimmed: false,
  };
}

function isBeforeReadingTitle(title: string): boolean {
  return /^(?:before\s+(?:you\s+)?read(?:ing)?|think\s+ahead|beyond\s+the\s+story|pre-?reading)\b/i.test(
    normalizeTitle(title)
  );
}

function isGlossaryTitle(title: string): boolean {
  return /^(?:glossary|word\s*list|key\s+vocabulary)\b/i.test(
    normalizeTitle(title)
  );
}

function isProjectOrExitTitle(title: string): boolean {
  return /^(?:projects?|exit\s+test|final\s+test|review\s+test)\b/i.test(
    normalizeTitle(title)
  );
}

/**
 * Kiểm tra xem cuốn sách có kiểu "dồn toàn bộ bài tập ra cuối sách" (như Oxford Bookworms) hay không:
 * - Có >= 2 chương truyện chính (`story_chapter`).
 * - KHÔNG có khối bài tập xen kẽ giữa chương đầu và chương cuối.
 * - Có ít nhất 1 bài tập thuộc dạng "Trước khi đọc" (`Before Reading`/`Think Ahead`) hoặc bài tập gắn số chương (`Chapter X Check`, `Chapters X & Y`) bị đẩy nằm sau chương truyện cuối cùng.
 * Nếu sách đã xen kẽ bài tập theo mạch chuẩn của NXB → trả `false` để giữ nguyên 100% trật tự gốc.
 */
export function isBookBackLoadedActivities(
  items: ReadonlyArray<{
    title: string;
    sectionIntent?: SectionPedagogicalIntent;
  }>
): boolean {
  const storyIndices: number[] = [];
  for (let i = 0; i < items.length; i += 1) {
    if (items[i].sectionIntent === 'story_chapter') {
      storyIndices.push(i);
    }
  }
  if (storyIndices.length < 2) return false;

  const firstStoryIdx = storyIndices[0];
  const lastStoryIdx = storyIndices[storyIndices.length - 1];
  let interleavedExerciseCount = 0;
  let backLoadedTargetCount = 0;

  for (let i = 0; i < items.length; i += 1) {
    if (items[i].sectionIntent !== 'exercise_block') continue;
    const title = items[i].title ?? '';
    if (i > firstStoryIdx && i < lastStoryIdx) {
      interleavedExerciseCount += 1;
    } else if (i > lastStoryIdx) {
      if (
        isBeforeReadingTitle(title) ||
        extractReferencedChapterNumbers(title).length > 0
      ) {
        backLoadedTargetCount += 1;
      }
    }
  }

  return interleavedExerciseCount === 0 && backLoadedTargetCount >= 1;
}

function isGenericChapterExerciseTitle(title: string): boolean {
  const low = normalizeTitle(title).toLowerCase();
  if (
    isBeforeReadingTitle(low) ||
    isProjectOrExitTitle(low) ||
    isGlossaryTitle(low) ||
    /^(?:vocabulary|focus\s+on|dossier|grammar|after[\s-]+reading|discussion|beyond\s+the\s+story)\b/i.test(
      low
    )
  ) {
    return false;
  }
  return /^(?:activities|exercises?|chapter\s*\d*\s*check|understanding\s+the\s+text|comprehension(?:\s+check)?|the\s+text\s+and\s+beyond)\b/i.test(
    low
  );
}

/**
 * Bóc tách bài tập tương tác từ đoạn Markdown bài tập bị dính ở cuối chương
 * hoặc từ mục bài tập tách rời (VD: Comprehension Check, Chapter Check, Activities).
 */
export function extractAutoActivitiesFromExerciseMarkdown(
  markdown: string,
  fallbackTitle = 'Activities'
): ParsedReadingActivityDraft[] {
  const clean = String(markdown ?? '').trim();
  if (!clean) return [];
  const wrapped = /^\s*#/m.test(clean)
    ? clean
    : `## ${fallbackTitle}\n\n${clean}`;
  try {
    const parsed = parseReadingBulkInput(wrapped, { fallbackTitle });
    // Chỉ tự động bóc tách các dạng bài tập tương tác có cấu trúc rõ ràng;
    // KHÔNG bao giờ tự bịa `short_answer` hay `writing_project` từ văn bản thường.
    const STRUCTURED_INTERACTIVE_TYPES = new Set([
      'multiple_choice',
      'true_false',
      'matching',
      'fill_word_bank',
      'ordering',
      'inline_choice',
      'multi_select',
      'text_highlight',
    ]);
    return parsed.sections
      .flatMap((s) => s.activities)
      .filter((act) => STRUCTURED_INTERACTIVE_TYPES.has(act.activity_type));
  } catch {
    return [];
  }
}

function mergeExerciseSectionIntoStoryDraft(
  targetStory: ParsedReadingSectionDraft,
  sec: ParsedReadingSectionDraft
): void {
  const extraAiText = sec.content_markdown?.trim();
  const resolvedActs =
    sec.activities.length > 0
      ? sec.activities
      : extraAiText
        ? extractAutoActivitiesFromExerciseMarkdown(extraAiText, sec.title)
        : [];
  targetStory.activities = [
    ...targetStory.activities,
    ...resolvedActs.map((a, aIdx) => ({
      ...a,
      sort_order: targetStory.activities.length + aIdx + 1,
    })),
  ];
  if (extraAiText) {
    targetStory.aiSourceMarkdown = [
      targetStory.aiSourceMarkdown || targetStory.content_markdown,
      `## ${sec.title}\n\n${extraAiText}`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  targetStory.hasExercises = true;
  targetStory.reorderedNote = `🔀 Đã ghép "${sec.title}" vào cột Phải chương này (Chia đôi màn hình)`;
}

export function organizeReadingBookSectionsSmart(
  inputSections: ParsedReadingSectionDraft[],
  options: SmartOrganizeOptions
): {
  sections: ParsedReadingSectionDraft[];
  summary: SmartOrganizeSummary;
} {
  // Deep clone sections safely and normalize base content to originalContentMarkdown if present
  const working: ParsedReadingSectionDraft[] = inputSections.map((sec) => {
    const fullOriginal = sec.originalContentMarkdown ?? sec.content_markdown ?? null;
    const intent = classifySectionPedagogicalIntent({
      ...sec,
      content_markdown: fullOriginal,
    });
    const excluded = options.skipMetadata && intent === 'metadata_skip';
    const shouldPurgeActivities =
      intent === 'metadata_skip' || intent === 'read_only_reference';
    return {
      ...sec,
      content_markdown: fullOriginal,
      originalContentMarkdown: fullOriginal,
      word_count: fullOriginal ? countPlainWords(fullOriginal) : sec.word_count ?? 0,
      sectionIntent: intent,
      excludedFromImport: excluded,
      hasExercises: shouldPurgeActivities ? false : sec.hasExercises,
      activities: shouldPurgeActivities ? [] : sec.activities,
      reorderedNote: undefined,
      aiSourceMarkdown: shouldPurgeActivities ? null : sec.aiSourceMarkdown ?? null,
    };
  });

  const isBackLoadedBook = isBookBackLoadedActivities(working);
  let finalList: ParsedReadingSectionDraft[] = working;
  let reorderedOrPairedCount = 0;

  if (options.autoReorderBackActivities && isBackLoadedBook) {
    // Identify story chapters and their numbers
    const storyByChapterNum = new Map<number, ParsedReadingSectionDraft>();
    const storyIndices: number[] = [];
    working.forEach((sec, idx) => {
      if (sec.sectionIntent === 'story_chapter') {
        storyIndices.push(idx);
        const chNums = extractReferencedChapterNumbers(sec.title);
        if (chNums.length > 0 && !storyByChapterNum.has(chNums[0])) {
          storyByChapterNum.set(chNums[0], sec);
        }
      }
    });

    const firstStoryIdx = storyIndices.length > 0 ? storyIndices[0] : -1;

    const metaBucket: ParsedReadingSectionDraft[] = [];
    const introBucket: ParsedReadingSectionDraft[] = [];
    const beforeReadingBucket: ParsedReadingSectionDraft[] = [];
    const storyChapters: ParsedReadingSectionDraft[] = [];
    const afterChapterBlocks = new Map<number, ParsedReadingSectionDraft[]>();
    const dossierBucket: ParsedReadingSectionDraft[] = [];
    const afterReadingBucket: ParsedReadingSectionDraft[] = [];
    const projectBucket: ParsedReadingSectionDraft[] = [];
    const glossaryBucket: ParsedReadingSectionDraft[] = [];

    for (let idx = 0; idx < working.length; idx++) {
      const sec = working[idx];
      if (sec.sectionIntent === 'metadata_skip') {
        metaBucket.push(sec);
        continue;
      }
      if (sec.sectionIntent === 'read_only_reference') {
        if (isGlossaryTitle(sec.title)) {
          glossaryBucket.push(sec);
        } else {
          introBucket.push(sec);
        }
        continue;
      }

      if (sec.sectionIntent === 'story_chapter') {
        if (sec.sectionRole === 'dossier' || /^(?:focus\s+on|dossier)\b/i.test(normalizeTitle(sec.title))) {
          dossierBucket.push(sec);
        } else {
          storyChapters.push(sec);
        }
        continue;
      }

      // exercise_block
      if (isBeforeReadingTitle(sec.title)) {
        if (firstStoryIdx >= 0 && idx > firstStoryIdx) {
          sec.reorderedNote = '🔀 Đã đưa từ cuối sách → đầu sách (Trước khi đọc)';
          reorderedOrPairedCount += 1;
        }
        beforeReadingBucket.push(sec);
        continue;
      }

      const refChs = extractReferencedChapterNumbers(sec.title);
      if (refChs.length === 1 && storyByChapterNum.has(refChs[0])) {
        // 1-1 match (e.g. Chapter 2 Check -> merge straight into Chapter 2's Right column!)
        const targetStory = storyByChapterNum.get(refChs[0])!;
        mergeExerciseSectionIntoStoryDraft(targetStory, sec);
        reorderedOrPairedCount += 1;
        continue;
      }

      if (refChs.length >= 2) {
        const anchorCh = refChs[refChs.length - 1];
        if (storyByChapterNum.has(anchorCh)) {
          sec.reorderedNote = `🔀 Đã dời từ cuối sách → ngay sau Chapter ${anchorCh}`;
          reorderedOrPairedCount += 1;
          const list = afterChapterBlocks.get(anchorCh) ?? [];
          list.push(sec);
          afterChapterBlocks.set(anchorCh, list);
          continue;
        }
      }

      if (isProjectOrExitTitle(sec.title)) {
        projectBucket.push(sec);
      } else {
        afterReadingBucket.push(sec);
      }
    }

    const interleavedStories: ParsedReadingSectionDraft[] = [];
    for (const ch of storyChapters) {
      interleavedStories.push(ch);
      const chNums = extractReferencedChapterNumbers(ch.title);
      if (chNums.length > 0) {
        const pairedAfter = afterChapterBlocks.get(chNums[0]) ?? [];
        interleavedStories.push(...pairedAfter);
        afterChapterBlocks.delete(chNums[0]);
      }
    }

    // Any remaining chapter-keyed blocks whose chapter wasn't encountered
    for (const leftover of afterChapterBlocks.values()) {
      afterReadingBucket.push(...leftover);
    }

    finalList = [
      ...metaBucket,
      ...introBucket,
      ...beforeReadingBucket,
      ...interleavedStories,
      ...dossierBucket,
      ...afterReadingBucket,
      ...projectBucket,
      ...glossaryBucket,
    ];
  } else {
    // Ngay cả khi sách xếp xen kẽ (không dồn cuối sách), nếu mục Nhân vật / Introduction / Book brief
    // bị đẩy nằm sau bài tập hoặc Chapter 1, nhẹ nhàng đưa các mục đầu sách này lên trước tiên
    // và giữ nguyên 100% trật tự tương đối của các chương & bài tập còn lại.
    const firstNonIntroContentIdx = finalList.findIndex(
      (s) =>
        !s.excludedFromImport &&
        (s.sectionIntent === 'exercise_block' || s.sectionIntent === 'story_chapter')
    );
    const hasMisplacedFrontIntro =
      firstNonIntroContentIdx >= 0 &&
      finalList.some(
        (s, idx) =>
          idx > firstNonIntroContentIdx &&
          !s.excludedFromImport &&
          s.sectionIntent === 'read_only_reference' &&
          isFrontIntroReferenceTitle(s.title)
      );

    if (hasMisplacedFrontIntro) {
      const leadingMeta: ParsedReadingSectionDraft[] = [];
      const hoistedIntros: ParsedReadingSectionDraft[] = [];
      const remaining: ParsedReadingSectionDraft[] = [];

      for (let i = 0; i < finalList.length; i += 1) {
        const sec = finalList[i];
        if (
          sec.sectionIntent === 'metadata_skip' &&
          hoistedIntros.length === 0 &&
          remaining.length === 0
        ) {
          leadingMeta.push(sec);
        } else if (
          !sec.excludedFromImport &&
          sec.sectionIntent === 'read_only_reference' &&
          isFrontIntroReferenceTitle(sec.title)
        ) {
          if (i > firstNonIntroContentIdx) {
            sec.reorderedNote =
              '🔀 Đã đưa mục Giới thiệu / Nhân vật lên đúng đầu sách';
            reorderedOrPairedCount += 1;
          }
          hoistedIntros.push(sec);
        } else {
          remaining.push(sec);
        }
      }

      finalList = [...leadingMeta, ...hoistedIntros, ...remaining];
    }

    // Gộp bài tập của từng chương vào cột Phải của chính chương truyện đó để hiển thị chia đôi màn hình
    // (giữ nguyên 100% thứ tự các chương truyện trong sách xen kẽ như Robin Hood)
    const storyByChapNum = new Map<number, ParsedReadingSectionDraft>();
    for (const s of finalList) {
      if (s.sectionIntent === 'story_chapter' && !s.excludedFromImport) {
        const chNums = extractReferencedChapterNumbers(s.title);
        if (chNums.length > 0 && !storyByChapNum.has(chNums[0])) {
          storyByChapNum.set(chNums[0], s);
        }
      }
    }

    const pairedList: ParsedReadingSectionDraft[] = [];
    let lastStorySec: ParsedReadingSectionDraft | null = null;
    for (let i = 0; i < finalList.length; i += 1) {
      const sec = finalList[i];
      if (sec.excludedFromImport || sec.sectionIntent !== 'exercise_block') {
        if (sec.sectionIntent === 'story_chapter' && !sec.excludedFromImport) {
          lastStorySec = sec;
        } else if (sec.sectionIntent === 'read_only_reference') {
          lastStorySec = null;
        }
        pairedList.push(sec);
        continue;
      }

      const refChs = extractReferencedChapterNumbers(sec.title);
      if (refChs.length === 1 && storyByChapNum.has(refChs[0])) {
        const target = storyByChapNum.get(refChs[0])!;
        mergeExerciseSectionIntoStoryDraft(target, sec);
        reorderedOrPairedCount += 1;
        continue;
      }

      if (
        refChs.length === 0 &&
        lastStorySec &&
        isGenericChapterExerciseTitle(sec.title)
      ) {
        mergeExerciseSectionIntoStoryDraft(lastStorySec, sec);
        reorderedOrPairedCount += 1;
        continue;
      }

      pairedList.push(sec);
    }
    finalList = pairedList;
  }

  let trimmedStoryCount = 0;
  let storyCount = 0;
  let exerciseCount = 0;
  let readOnlyCount = 0;
  let skippedMetadataCount = 0;

  const finalized = finalList.map((sec, idx) => {
    const intent = sec.sectionIntent ?? classifySectionPedagogicalIntent(sec);
    const shouldSuppressActs =
      intent === 'metadata_skip' || intent === 'read_only_reference';
    let nextContent = sec.originalContentMarkdown ?? sec.content_markdown ?? null;
    let nextWordCount = nextContent ? countPlainWords(nextContent) : sec.word_count ?? 0;
    let nextAiSource = shouldSuppressActs ? null : sec.aiSourceMarkdown ?? null;
    let nextActivities = shouldSuppressActs ? [] : [...sec.activities];

    if (!shouldSuppressActs && intent === 'exercise_block' && nextActivities.length === 0 && nextContent) {
      const autoActs = extractAutoActivitiesFromExerciseMarkdown(nextContent, sec.title);
      if (autoActs.length > 0) {
        nextActivities = autoActs;
      }
    }

    if (
      options.trimExercisesFromStory &&
      intent === 'story_chapter' &&
      nextContent
    ) {
      const trimmed = stripInlineExercisesFromStoryMarkdown(nextContent);
      if (trimmed.wasTrimmed && trimmed.strippedExerciseMarkdown) {
        const extractedFromInline = extractAutoActivitiesFromExerciseMarkdown(
          trimmed.strippedExerciseMarkdown,
          `${sec.title} Check`
        );
        if (extractedFromInline.length > 0) {
          nextActivities = [
            ...nextActivities,
            ...extractedFromInline.map((a, idx2) => ({
              ...a,
              sort_order: nextActivities.length + idx2 + 1,
            })),
          ];
        }
        nextAiSource = [trimmed.strippedExerciseMarkdown, nextAiSource]
          .filter(Boolean)
          .join('\n\n');
        nextContent = trimmed.cleanedStoryMarkdown;
        nextWordCount = countPlainWords(nextContent);
        trimmedStoryCount += 1;
      }
    }

    const hasExercises = shouldSuppressActs
      ? false
      : detectSectionHasExercises(
          {
            ...sec,
            activities: nextActivities,
            content_markdown: sec.originalContentMarkdown ?? nextContent,
            aiSourceMarkdown: nextAiSource,
          },
          intent
        );

    if (sec.excludedFromImport) skippedMetadataCount += 1;
    else if (intent === 'read_only_reference') readOnlyCount += 1;
    else if (intent === 'story_chapter') storyCount += 1;
    else if (intent === 'exercise_block') exerciseCount += 1;

    return {
      ...sec,
      sort_order: idx + 1,
      sectionIntent: intent,
      hasExercises,
      activities: nextActivities,
      content_markdown: nextContent,
      word_count: nextWordCount,
      aiSourceMarkdown: nextAiSource,
    };
  });

  return {
    sections: finalized,
    summary: {
      totalSections: finalized.length,
      storyCount,
      exerciseCount,
      readOnlyCount,
      skippedMetadataCount,
      reorderedOrPairedCount,
      trimmedStoryCount,
      isBackLoadedBook,
    },
  };
}

/**
 * Tính lại bảng tóm tắt số lượng mục theo trạng thái hiện tại trên Preview.
 */
export function recomputeSmartOrganizeSummary(
  sections: ParsedReadingSectionDraft[],
  prevSummary?: SmartOrganizeSummary | null
): SmartOrganizeSummary {
  let storyCount = 0;
  let exerciseCount = 0;
  let readOnlyCount = 0;
  let skippedMetadataCount = 0;

  for (const sec of sections) {
    if (sec.excludedFromImport || sec.sectionIntent === 'metadata_skip') {
      skippedMetadataCount += 1;
    } else if (sec.sectionIntent === 'read_only_reference') {
      readOnlyCount += 1;
    } else if (sec.sectionIntent === 'story_chapter') {
      storyCount += 1;
    } else if (sec.sectionIntent === 'exercise_block') {
      exerciseCount += 1;
    }
  }

  return {
    totalSections: sections.length,
    storyCount,
    exerciseCount,
    readOnlyCount,
    skippedMetadataCount,
    reorderedOrPairedCount: prevSummary?.reorderedOrPairedCount ?? 0,
    trimmedStoryCount: prevSummary?.trimmedStoryCount ?? 0,
  };
}

/**
 * Đổi vai trò sư phạm của 1 mục ngay trên giao diện Preview:
 * Nếu chuyển sang `metadata_skip` hoặc `read_only_reference`, tự động xóa sạch bài tập giả & cảnh báo tức thì.
 */
export function overrideSectionIntent(
  sections: ParsedReadingSectionDraft[],
  tempId: string,
  nextIntent: SectionPedagogicalIntent
): ParsedReadingSectionDraft[] {
  return sections.map((sec) => {
    if (sec.tempId !== tempId) return sec;
    if (nextIntent === 'metadata_skip') {
      return {
        ...sec,
        sectionIntent: 'metadata_skip',
        excludedFromImport: true,
        hasExercises: false,
        activities: [],
        aiSourceMarkdown: null,
        reorderedNote: '🗑️ Đã đặt Bỏ qua (không nhập, 0 bài tập)',
      };
    }
    if (nextIntent === 'read_only_reference') {
      return {
        ...sec,
        sectionIntent: 'read_only_reference',
        excludedFromImport: false,
        hasExercises: false,
        activities: [],
        aiSourceMarkdown: null,
        reorderedNote: 'ℹ️ Đã đặt Chỉ đọc (0 bài tập)',
      };
    }
    if (nextIntent === 'exercise_block') {
      return {
        ...sec,
        sectionIntent: 'exercise_block',
        excludedFromImport: false,
        hasExercises: true,
        aiSourceMarkdown:
          sec.aiSourceMarkdown ?? sec.originalContentMarkdown ?? sec.content_markdown ?? null,
      };
    }
    // story_chapter
    return {
      ...sec,
      sectionIntent: 'story_chapter',
      excludedFromImport: false,
      hasExercises:
        sec.activities.length > 0 || Boolean(sec.aiSourceMarkdown?.trim()),
    };
  });
}

/**
 * Áp dụng kết quả phân loại cấu trúc toàn sách từ AI Co-Pilot lên danh sách mục Preview.
 */
export function applyAiStructureClassifications(
  sections: ParsedReadingSectionDraft[],
  aiItems: ReadonlyArray<{
    tempId: string;
    intent: SectionPedagogicalIntent;
    reason?: string;
  }>,
  options?: Pick<SmartOrganizeOptions, 'skipMetadata'>
): {
  sections: ParsedReadingSectionDraft[];
  changedCount: number;
  summary: SmartOrganizeSummary;
} {
  const byId = new Map(aiItems.map((it) => [it.tempId, it]));
  let changedCount = 0;

  let next = [...sections];
  for (const sec of sections) {
    const ai = byId.get(sec.tempId);
    if (!ai) continue;
    const prevIntent = sec.sectionIntent;
    if (prevIntent !== ai.intent) {
      changedCount += 1;
      next = overrideSectionIntent(next, sec.tempId, ai.intent);
    }
    next = next.map((item) => {
      if (item.tempId !== sec.tempId) return item;
      const shouldExclude =
        ai.intent === 'metadata_skip'
          ? options?.skipMetadata !== false
          : false;
      return {
        ...item,
        excludedFromImport: shouldExclude,
        reorderedNote: ai.reason
          ? `🤖 AI: ${ai.reason}`
          : item.reorderedNote,
      };
    });
  }

  return {
    sections: next,
    changedCount,
    summary: recomputeSmartOrganizeSummary(next),
  };
}

// For an untyped numbered list the answer file may be the first reliable type
// signal. Preserve original item IDs and never replace a teacher's chosen type.
function listWithKey(activity: ReadingActivityRecord, block: ParsedAnswerKeyBlock) {
  const questions = (activity.payload as ShortAnswerPayload).questions ?? [];
  const items = questions.map(({ id, prompt }) => ({ id, text: prompt.replace(/^\d+[.)]\s*/u, '') }));
  const ids = new Set(items.map(item => item.id));
  if (!items.length || ids.size !== items.length) return;
  const key = block.answerKey;
  if (block.detectedPattern === 'true_false' && key && !Array.isArray(key) &&
      Object.keys(key).length === ids.size && items.every(item => typeof key[item.id] === 'boolean')) {
    return { ...activity, activity_type: 'true_false' as const, payload: { items } };
  }
  if (Array.isArray(key) && key.length && new Set(key).size === key.length && key.every(id => ids.has(id))) {
    if (block.detectedPattern === 'multi_select') {
      return { ...activity, activity_type: 'multi_select' as const, payload: { items, max_select: key.length } };
    }
    if (block.detectedPattern === 'ordering' && key.length === ids.size) {
      return { ...activity, activity_type: 'ordering' as const, payload: { items } };
    }
  }
}

/**
 * Tự động áp dụng chuỗi Markdown Answer Key (phát hiện từ file thứ 2 hoặc cuối file .md trong ZIP)
 * trực tiếp vào các hoạt động vừa tách trong bảng Xem trước.
 */
export function applyAnswerKeyMarkdownToDraftSections(
  sections: ParsedReadingSectionDraft[],
  answerKeyMarkdown: string
): {
  sections: ParsedReadingSectionDraft[];
  appliedCount: number;
  totalBlocks: number;
} {
  const cleanKey = String(answerKeyMarkdown ?? '').trim();
  if (!cleanKey || sections.length === 0) {
    return { sections, appliedCount: 0, totalBlocks: 0 };
  }

  const parsed = parseReadingBulkAnswerKey(cleanKey);
  if (parsed.blocks.length === 0) {
    return { sections, appliedCount: 0, totalBlocks: 0 };
  }

  const epSections: ReadingSectionRecord[] = sections.map((s) => ({
    id: s.tempId,
    book_id: 'draft-book',
    category: s.category,
    title: s.title,
    sort_order: s.sort_order,
    is_unlocked: s.is_unlocked,
    content_markdown: s.content_markdown ?? null,
    word_count: s.word_count ?? 0,
  }));

  const epActivities: ReadingActivityRecord[] = [];
  const untypedLists = new Set<string>();
  for (const s of sections) {
    for (const a of s.activities) {
      if (a.untypedList) untypedLists.add(a.tempId);
      epActivities.push({
        id: a.tempId,
        section_id: s.tempId,
        sort_order: a.sort_order,
        title: a.title,
        instruction: a.instruction,
        activity_type: a.activity_type,
        grading_mode: a.grading_mode,
        payload: a.payload,
        answer_key: a.answer_key,
        item_explanations: a.item_explanations,
      });
    }
  }

  if (epActivities.length === 0) {
    return { sections, appliedCount: 0, totalBlocks: parsed.blocks.length };
  }

  const matches = matchParsedAnswerKeysToBook(
    parsed.blocks,
    epSections,
    epActivities
  );

  const patchByActId = new Map<
    string,
    {
      activity_type: ReadingActivityRecord['activity_type'];
      payload: ReadingActivityRecord['payload'];
      answer_key: ReadingActivityRecord['answer_key'];
      grading_mode: ReadingActivityRecord['grading_mode'];
      item_explanations: Record<string, string>;
    }
  >();

  for (const m of matches) {
    if (m.action === 'skip' || !m.matchedActivity) continue;
    let targetAct = m.matchedActivity;
    if (m.effectiveGradingMode === 'auto' && targetAct.activity_type === 'short_answer') {
      if (!untypedLists.has(targetAct.id)) continue;
      const refined = listWithKey(targetAct, m.block);
      if (!refined) continue;
      targetAct = refined;
    }
    const remapped = remapParsedAnswerKeyForActivity(
      m.block,
      targetAct,
      m.effectiveGradingMode
    );
    const needsRewrite = targetAct.activity_type === 'true_false' && m.block.requiresCorrection &&
      (targetAct.payload as TrueFalsePayload).require_false_reason === undefined;
    patchByActId.set(targetAct.id, {
      activity_type: targetAct.activity_type,
      payload: needsRewrite ? { ...targetAct.payload, require_false_reason: true } : targetAct.payload,
      answer_key: remapped.mappedAnswerKey,
      grading_mode: m.effectiveGradingMode,
      item_explanations: {
        ...(targetAct.item_explanations ?? {}),
        ...(remapped.itemExplanations ?? m.block.itemExplanations),
      },
    });
  }

  if (patchByActId.size === 0) {
    return { sections, appliedCount: 0, totalBlocks: parsed.blocks.length };
  }

  const nextSections = sections.map((sec) => ({
    ...sec,
    activities: sec.activities.map((act) => {
      const patch = patchByActId.get(act.tempId);
      if (!patch) return act;
      return {
        ...act,
        ...patch,
        warnings: act.warnings.filter(
          (w) => !/chưa có đáp án|AI gợi ý/i.test(w)
        ),
      };
    }),
  }));

  return {
    sections: nextSections,
    appliedCount: patchByActId.size,
    totalBlocks: parsed.blocks.length,
  };
}

export function annotateZipImagesAndDetectCover(
  sections: ParsedReadingSectionDraft[],
  images: MinerUImageAsset[]
): {
  images: MinerUImageAsset[];
  suggestedCoverImageId: string | null;
  missingImageRefs: string[];
} {
  if (images.length === 0 && sections.length === 0) {
    return { images, suggestedCoverImageId: null, missingImageRefs: [] };
  }

  // Collect every markdown image reference & which section uses it
  const refUsageByNorm = new Map<
    string,
    { sectionTitle: string; isHighRes: boolean }
  >();
  const refUsageByBase = new Map<
    string,
    { sectionTitle: string; isHighRes: boolean }
  >();
  const allMdRefs: string[] = [];

  for (const sec of sections) {
    const md = sec.originalContentMarkdown ?? sec.content_markdown ?? '';
    if (!md) continue;
    const isHighRes =
      sec.sectionIntent === 'metadata_skip' ||
      sec.sectionIntent === 'read_only_reference' ||
      sec.sectionRole === 'dossier';

    const re = /!\[[^\]]*\]\(([^)]+)\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(md)) !== null) {
      const rawUrl = m[1].trim().replace(/^<|>$/g, '');
      if (/^https?:\/\//i.test(rawUrl)) continue;

      if (/^data:image\//i.test(rawUrl)) {
        const cleanData = rawUrl.replace(/\s+/g, '');
        allMdRefs.push(cleanData);
        if (!refUsageByNorm.has(cleanData)) {
          refUsageByNorm.set(cleanData, {
            sectionTitle: sec.title,
            isHighRes,
          });
        }
        continue;
      }

      const norm = normalizePathSafe(rawUrl);
      const base = norm.split('/').pop() ?? norm;
      allMdRefs.push(rawUrl);
      if (norm && !refUsageByNorm.has(norm)) {
        refUsageByNorm.set(norm, { sectionTitle: sec.title, isHighRes });
      }
      if (base && !refUsageByBase.has(base)) {
        refUsageByBase.set(base, { sectionTitle: sec.title, isHighRes });
      }
    }
  }

  // Also check base64 tokens outside standard ![alt](...) if any
  for (const sec of sections) {
    const md = sec.originalContentMarkdown ?? sec.content_markdown ?? '';
    for (const b64 of extractBase64ImagesFromMarkdown(md)) {
      if (!refUsageByNorm.has(b64.dataUrl)) {
        refUsageByNorm.set(b64.dataUrl, {
          sectionTitle: sec.title,
          isHighRes:
            sec.sectionIntent === 'metadata_skip' ||
            sec.sectionIntent === 'read_only_reference',
        });
      }
    }
  }

  const knownAssetKeys = new Set<string>();
  let suggestedCoverId: string | null = null;
  let bestCoverScore = -1;

  const annotated = images.map((img, idx) => {
    const norm = img.isBase64Embedded
      ? img.normalizedPath
      : normalizePathSafe(img.rawPath);
    const base = img.isBase64Embedded
      ? img.normalizedPath
      : norm.split('/').pop() ?? norm;
    if (norm) knownAssetKeys.add(norm);
    if (base) knownAssetKeys.add(base);

    const hit = refUsageByNorm.get(norm) ?? refUsageByBase.get(base);
    const isUnusedInMarkdown = !hit;

    // Score potential cover: filename mentions cover/bia, portrait aspect ratio, appears early or in metadata_skip
    let coverScore = 0;
    const isPortrait =
      typeof img.width === 'number' &&
      typeof img.height === 'number' &&
      img.height >= img.width * 1.15 &&
      img.width >= 200;
    if (/(?:cover|bia|front)/i.test(img.fileName)) coverScore += 50;
    if (isPortrait) coverScore += 25;
    if (hit && /thông tin|cover|intro|book brief/i.test(hit.sectionTitle)) {
      coverScore += 20;
    }
    if (idx <= 2) coverScore += 10 - idx * 3;
    if (coverScore > bestCoverScore && !img.autoExcludedReason && (isPortrait || /(?:cover|bia)/i.test(img.fileName))) {
      bestCoverScore = coverScore;
      suggestedCoverId = img.id;
    }

    const isSuggestedCover = img.id === suggestedCoverId;
    const shouldAutoExclude =
      Boolean(img.autoExcludedReason) || isUnusedInMarkdown;

    return {
      ...img,
      usedInSectionTitle: hit?.sectionTitle,
      isHighResTarget: Boolean(hit?.isHighRes || isSuggestedCover),
      isUnusedInMarkdown,
      isSuggestedCover,
      excluded: img.autoExcludedReason ? true : shouldAutoExclude,
      autoExcludedReason:
        img.autoExcludedReason ??
        (isUnusedInMarkdown ? 'Ảnh thừa (không được nhúng trong .md)' : undefined),
    };
  });

  // Compute missing refs (referenced in .md but missing from ZIP/upload)
  const missingSet = new Set<string>();
  for (const rawRef of allMdRefs) {
    if (/^data:image\//i.test(rawRef)) continue;
    const norm = normalizePathSafe(rawRef);
    const base = norm.split('/').pop() ?? norm;
    if (!knownAssetKeys.has(norm) && !knownAssetKeys.has(base)) {
      missingSet.add(rawRef);
    }
  }

  return {
    images: annotated.map((im) => ({
      ...im,
      isSuggestedCover: im.id === suggestedCoverId,
      isHighResTarget: Boolean(im.isHighResTarget || im.id === suggestedCoverId),
    })),
    suggestedCoverImageId: suggestedCoverId,
    missingImageRefs: Array.from(missingSet),
  };
}
