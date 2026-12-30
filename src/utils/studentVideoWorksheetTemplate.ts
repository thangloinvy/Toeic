import {
  splitWorksheetBlanks,
  stripWorksheetAnswerMarker,
  worksheetAnchor,
  type InlineAnswerLayout,
} from './videoWorksheetInlineAnswers';
import { parseVideoWorksheetMarkdown, type VideoMarkdownBlock } from './videoWorksheetMarkdown';
import type { VideoWorksheetMedia } from './videoWorksheetMedia';

export type StudentVideoBlockKind =
  | 'open_auto'
  | 'image_gallery'
  | 'underline_choice'
  | 'prediction_recall'
  | 'listening_split_2b'
  | 'listening_split_2c'
  | 'numeric_blank'
  | 'project_planner'
  | 'generic_entity_table';

export interface StudentInlineChoice {
  slotIndex: number;
  numberLabel: string;
  prefix: string;
  options: [string, string] | string[];
  suffix: string;
  rawPrompt: string;
}

export interface StudentImagePredictionItem {
  slotIndex: number;
  imageSrc: string | null;
  imageAlt: string;
  label: string;
  caption: string;
}

export interface StudentOpenItem {
  slotIndex: number;
  numberLabel: string;
  promptText: string;
}

export interface StudentNumericBlankItem {
  slotIndex: number;
  numberLabel: string;
  before: string;
  after: string;
  isNumeric: boolean;
  rawPrompt: string;
}

export interface StudentListeningEntity2b {
  slotIndex: number;
  numberLabel: string;
  entityName: string;
  options: string[];
  hasOptionBank: boolean;
}

export interface StudentListeningDetailSegment {
  text: string;
  slotIndex?: number;
}

export interface StudentListeningEntity2c {
  entityName: string;
  numberLabel: string;
  slotIndexes: number[];
  segments: StudentListeningDetailSegment[];
}

export interface StudentGenericTableEntity {
  entityName: string;
  rowIndex: number;
  cells: Array<{
    columnHeader: string;
    rawText: string;
    slotIndexes: number[];
    segments: StudentListeningDetailSegment[];
  }>;
}

export interface StudentVideoTemplateBlock {
  id: string;
  kind: StudentVideoBlockKind;
  instructionText?: string;
  slotIndexes: number[];
  openItems?: StudentOpenItem[];
  imageItems?: StudentImagePredictionItem[];
  choiceItems?: StudentInlineChoice[];
  recallSourceSlotIndexes?: number[];
  numericItems?: StudentNumericBlankItem[];
  listening2bTitle?: string;
  listening2bGuide?: string;
  /** Only generated prompts have a translation. Keep teacher-supplied text intact. */
  listeningGuideEn?: string;
  listening2bEntities?: StudentListeningEntity2b[];
  listening2bOptions?: string[];
  listening2cTitle?: string;
  listening2cGuide?: string;
  listening2cEntities?: StudentListeningEntity2c[];
  genericTableEntities?: StudentGenericTableEntity[];
  projectTitle?: string;
  projectItems?: StudentOpenItem[];
}

export interface StudentVideoSubSection {
  id: string;
  label: string;
  title: string;
  slotIndexes: number[];
  blocks: StudentVideoTemplateBlock[];
}

export interface StudentVideoStage {
  id: string;
  number: number;
  shortTitle: string;
  fullTitle: string;
  slotIndexes: number[];
  subSections: StudentVideoSubSection[];
}

export interface StudentVideoSlotMeta {
  slotIndex: number;
  stageId: string;
  stageIndex: number;
  stageTitle: string;
  subLabel: string;
  label: string;
  listeningPass?: '2b' | '2c';
  entitySlotIndex?: number;
  entityName?: string;
}

export interface StudentChapterTimestamp {
  label: string;
  seconds: number;
}

export interface StudentVideoTemplateModel {
  isStructuredTemplate: boolean;
  stages: StudentVideoStage[];
  slotMeta: Map<number, StudentVideoSlotMeta>;
  orderedSlotIndexes: number[];
  imageSlotIndexes: number[];
  hiddenIndexes: number[];
  hasListeningSplit: boolean;
  listening2bSlotIndexes: number[];
  listening2cSlotIndexes: number[];
  chapterTimestamps: StudentChapterTimestamp[];
}

const MONEY_TEXTBOOK_REASON_BANK = [
  'He/She is a cancer survivor.',
  'To help cancer patients.',
  'To raise money for cancer.',
  'He/She knew someone who had cancer.',
];

const PLAYBACK_POS_PREFIX = 'toeic:video-pos:';
const PLAYBACK_POS_TTL_MS = 30 * 24 * 60 * 60 * 1_000;

/** Maps technical provider names into learner-friendly Vietnamese labels. */
export function formatStudentProviderLabel(
  provider: VideoWorksheetMedia['provider']
): string {
  if (provider === 'GitHub Release') return 'Video bài học';
  return provider;
}

export function formatStageShortTitle(rawTitle: string, stageNumber: number): string {
  const upper = rawTitle.toUpperCase();
  if (upper.includes('BEFORE YOU WATCH') || upper.includes('TRƯỚC KHI XEM')) {
    return 'Trước khi xem';
  }
  if (upper.includes('WHILE YOU WATCH') || upper.includes('TRONG KHI XEM')) {
    return 'Trong khi xem';
  }
  if (upper.includes('AFTER YOU WATCH') || upper.includes('SAU KHI XEM')) {
    return 'Sau khi xem';
  }
  const stripped = rawTitle
    .replace(/^(?:(?:part|section|exercise|task|activity|phần|bài)\s+)?\d{1,2}\s*[.):\-–—]?\s*/i, '')
    .trim();
  return stripped || `Phần ${stageNumber}`;
}

function cleanDisplayText(raw: string): string {
  return stripWorksheetAnswerMarker(raw)
    .replace(/\[\[answer(?::[1-9]\d{0,2}(?::image)?)?\]\]/g, '')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/(?<!\*)\*([^*\n]+)\*/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .trim();
}

function splitNumberPrefix(text: string): { numberLabel: string; body: string } {
  const cleaned = cleanDisplayText(text);
  const m = /^(\d{1,2})\s*[.):\-]\s+(.+)$/.exec(cleaned);
  if (m) return { numberLabel: m[1], body: m[2].trim() };
  return { numberLabel: '', body: cleaned };
}

function detectTopSectionHeading(text: string): number | null {
  const cleaned = cleanDisplayText(text);
  const m = /^(?:(?:part|section|exercise|task|activity|phần|bài)\s+)?(\d{1,2})\b(?:\s*[.):\-–—]|\s+\S|$)/i.exec(
    cleaned
  );
  if (!m) return null;
  const num = Number(m[1]);
  return Number.isInteger(num) && num >= 1 && num <= 20 ? num : null;
}

function detectSubHeading(
  line: string,
  currentSub: string | null
): { letter: string; label: string } | null {
  const cleaned = cleanDisplayText(line);
  if (!cleaned) return null;
  const punct = /^([a-h])\s*[.):\-–—]\s+(.+)$/i.exec(cleaned);
  if (punct) return { letter: punct[1].toLowerCase(), label: cleaned };
  const bare = /^([a-h])\s+[A-ZÀ-Ỹ0-9“"‘'(]/.exec(cleaned);
  if (bare) {
    const letter = bare[1].toLowerCase();
    if (letter === 'a' && currentSub === null) return { letter, label: cleaned };
    if (
      currentSub &&
      letter.charCodeAt(0) - currentSub.charCodeAt(0) >= 1 &&
      letter.charCodeAt(0) - currentSub.charCodeAt(0) <= 2
    ) {
      return { letter, label: cleaned };
    }
  }
  return null;
}

const KNOWN_TWO_WORD_PHRASALS = new Set([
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

/**
 * Parses an inline slash-choice line (e.g. "1. give / do your time" or
 * "4. give / go through chemotherapy") into prefix, option chips, and suffix.
 * Returns null if the line does not match a crisp choice pattern.
 */
export function parseInlineChoiceLine(
  promptText: string,
  slotIndex: number
): StudentInlineChoice | null {
  const { numberLabel, body } = splitNumberPrefix(promptText);
  if (!body.includes(' / ')) return null;
  const rawParts = body.split(' / ');
  if (rawParts.length !== 2) return null;

  const leftTokens = rawParts[0].trim().split(/\s+/).filter(Boolean);
  const rightTokens = rawParts[1].trim().split(/\s+/).filter(Boolean);
  if (leftTokens.length === 0 || rightTokens.length === 0) return null;
  if (leftTokens.length > 6 && rightTokens.length > 6) return null;

  let optA = '';
  let optB = '';
  let prefix = '';
  let suffix = '';

  const firstTwoRight = rightTokens.slice(0, 2).join(' ').toLowerCase();
  const lastTwoLeft = leftTokens.slice(-2).join(' ').toLowerCase();

  // Case 1: e.g. "fight against / do a physical challenge" -> optA = "fight against", optB = "do", suffix = "a physical challenge"
  // Case 2: e.g. "give / go through chemotherapy" -> optA = "give", optB = "go through", suffix = "chemotherapy"
  // Case 3: e.g. "She wants to go on / raise money." -> prefix = "She wants to", optA = "go on", optB = "raise", suffix = "money."
  const takeRight =
    rightTokens.length >= 2 && KNOWN_TWO_WORD_PHRASALS.has(firstTwoRight)
      ? 2
      : 1;
  const takeLeft =
    leftTokens.length >= 2 && KNOWN_TWO_WORD_PHRASALS.has(lastTwoLeft)
      ? 2
      : 1;

  if (leftTokens.length <= takeLeft + 4) {
    // Choose the option span right next to the slash
    optA = leftTokens.slice(leftTokens.length - takeLeft).join(' ');
    prefix = leftTokens.slice(0, leftTokens.length - takeLeft).join(' ');
  } else {
    return null;
  }

  // If right side has only 1 token (or 2 tokens matching phrasal), the whole right side is optB
  if (rightTokens.length === takeRight) {
    optB = rightTokens.join(' ');
    suffix = '';
  } else {
    // Special guard: if right side is longer and matches "a physical challenge", keep optB = 1 (or 2 for phrasal)
    optB = rightTokens.slice(0, takeRight).join(' ');
    suffix = rightTokens.slice(takeRight).join(' ');
  }

  // Clean trailing punctuation from suffix into optB when suffix is empty
  if (!optA || !optB) return null;
  if (optA.toLowerCase() === optB.toLowerCase()) return null;

  return {
    slotIndex,
    numberLabel,
    prefix,
    options: [optA, optB],
    suffix,
    rawPrompt: cleanDisplayText(promptText),
  };
}

function normChoice(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFC')
    .replace(/[.,;:!?…]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Checks whether a stored answer string (either short option "give" or full
 * phrase "give your time") matches one of the choice chips.
 */
export function resolveSelectedChoiceOption(
  currentAnswer: string,
  options: readonly string[],
  suffix = '',
  prefix = ''
): string | null {
  const normAns = normChoice(currentAnswer);
  if (!normAns) return null;
  const normSuffix = normChoice(suffix);
  const normPrefix = normChoice(prefix);
  for (const opt of options) {
    const nOpt = normChoice(opt);
    if (normAns === nOpt) return opt;
    const withSuffix = normSuffix ? `${nOpt} ${normSuffix}` : nOpt;
    const full = normPrefix ? `${normPrefix} ${withSuffix}` : withSuffix;
    if (normAns === withSuffix || normAns === full) return opt;
  }
  return null;
}

/**
 * Splits a blank fill-in line (like "1. Cancer causes about ___ million deaths worldwide.")
 * into clean before/after text around the compact input box.
 */
export function extractNumericBlankParts(
  promptText: string,
  slotIndex: number,
  sectionContext = ''
): StudentNumericBlankItem | null {
  const { numberLabel, body } = splitNumberPrefix(promptText);
  if (!/_{3,}/.test(body)) return null;
  const parts = splitWorksheetBlanks(body);
  if (parts.length !== 2) return null;
  const before = parts[0].trim();
  const after = parts[1].trim();
  const hint = `${body} ${sectionContext}`.toLowerCase();
  const isNumeric =
    /\b(number|million|trillion|billion|hundred|thousand|kilometres?|kilometers?|times?|years?|percent|%|workers?|people|dollars?|pounds?|age|số|con số)\b/.test(
      hint
    );
  return {
    slotIndex,
    numberLabel,
    before,
    after,
    isNumeric,
    rawPrompt: cleanDisplayText(promptText),
  };
}

/**
 * Extracts optional chapter timestamp hints formatted like "01:24 - Part 2" or "[02:50] While watching".
 */
export function extractChapterTimestamps(
  ...sources: Array<string | null | undefined>
): StudentChapterTimestamp[] {
  const out: StudentChapterTimestamp[] = [];
  const seen = new Set<number>();
  const pattern = /(?:^|\n)\s*(?:[-*•]\s*)?\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*(?:[-–—:]\s*|\s+)([^\n]{2,60})/g;
  for (const source of sources) {
    if (!source) continue;
    for (const match of source.matchAll(pattern)) {
      const timeParts = match[1].split(':').map(Number);
      const seconds =
        timeParts.length === 3
          ? timeParts[0] * 3600 + timeParts[1] * 60 + timeParts[2]
          : timeParts[0] * 60 + timeParts[1];
      const label = cleanDisplayText(match[2]).slice(0, 42);
      if (!Number.isFinite(seconds) || seconds < 0 || seconds > 86400 || !label || seen.has(seconds)) {
        continue;
      }
      seen.add(seconds);
      out.push({ label, seconds });
      if (out.length >= 8) return out;
    }
  }
  return out;
}

/** Parses newline-separated multi-select reasons stored in a single answer slot. */
export function parseSelectedReasons(rawAnswer: string): string[] {
  return String(rawAnswer ?? '')
    .split(/\s*[;\n]\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Toggles a reason inside a multi-select answer slot while keeping order stable. */
export function toggleReasonSelection(
  rawAnswer: string,
  reason: string,
  allOptions: readonly string[]
): string {
  const current = parseSelectedReasons(rawAnswer);
  const exists = current.some((r) => r.toLowerCase() === reason.toLowerCase());
  const next = exists
    ? current.filter((r) => r.toLowerCase() !== reason.toLowerCase())
    : [...current, reason];
  // Keep canonical option order first, then any custom free-text reasons
  const ordered = [
    ...allOptions.filter((opt) => next.some((r) => r.toLowerCase() === opt.toLowerCase())),
    ...next.filter((r) => !allOptions.some((opt) => opt.toLowerCase() === r.toLowerCase())),
  ];
  return ordered.join('; ');
}

function stripEntityNumber(raw: string): { numberLabel: string; name: string } {
  const cleaned = cleanDisplayText(raw);
  const m = /^(\d{1,2})\s*[.):\-]?\s+(.+)$/.exec(cleaned);
  if (m) return { numberLabel: m[1], name: m[2].trim() };
  return { numberLabel: '', name: cleaned };
}

function isClassicMoneyReasonTable(
  columns: readonly string[],
  entities: readonly string[]
): boolean {
  const colText = columns.join(' ').toLowerCase();
  if (!colText.includes('reason')) return false;
  const entText = entities.join(' ').toLowerCase();
  return (
    entText.includes('sea blue') ||
    entText.includes('claire williamson') ||
    entText.includes('des lally') ||
    entText.includes('rob smith') ||
    entText.includes('eli lilly')
  );
}

function buildCellSegments(
  rawCell: string,
  slotIndexes: readonly number[]
): StudentListeningDetailSegment[] {
  const stripped = cleanDisplayText(rawCell);
  if (slotIndexes.length === 0) {
    return stripped ? [{ text: stripped }] : [];
  }
  if (/_{3,}/.test(stripped)) {
    const parts = splitWorksheetBlanks(stripped);
    const segments: StudentListeningDetailSegment[] = [];
    parts.forEach((part, idx) => {
      if (part) segments.push({ text: part });
      if (slotIndexes[idx] !== undefined) {
        segments.push({ text: '', slotIndex: slotIndexes[idx] });
      }
    });
    return segments;
  }
  // Single non-blank slot inside a detail cell
  return [
    ...(stripped ? [{ text: `${stripped} ` }] : []),
    ...slotIndexes.map((slotIndex) => ({ text: '', slotIndex })),
  ];
}

function detectProjectPlannerTitle(
  instructions: readonly string[],
  items: readonly StudentOpenItem[]
): string | null {
  const combined = `${instructions.join(' ')} ${items.map((it) => it.promptText).join(' ')}`.toLowerCase();
  if (combined.includes('charity') || combined.includes('từ thiện') || combined.includes('gây quỹ')) {
    return 'My Charity Project';
  }
  if (combined.includes('project') || combined.includes('plan') || combined.includes('dự án') || combined.includes('kế hoạch')) {
    return 'My Project Plan';
  }
  return null;
}

/**
 * Transforms a student video worksheet into a structured stage-based template
 * when it has 2+ numbered sections and an inline answer layout.
 * Single-section legacy worksheets return `isStructuredTemplate: false` so they
 * continue rendering the exact native `<VideoWorksheetMarkdown>` view.
 */
export function buildStudentVideoTemplateModel(params: {
  instructions: string;
  teacherGuidance?: string | null;
  layout: InlineAnswerLayout | null | undefined;
  questions: readonly string[];
  hiddenIndexes?: readonly number[];
}): StudentVideoTemplateModel {
  const { instructions, teacherGuidance, layout, questions } = params;
  const hiddenSet = new Set(params.hiddenIndexes ?? []);
  const hiddenIndexes = Array.from(hiddenSet)
    .filter((i) => i >= 0 && i < questions.length)
    .sort((a, b) => a - b);

  const chapterTimestamps = extractChapterTimestamps(teacherGuidance, instructions);

  const emptyModel: StudentVideoTemplateModel = {
    isStructuredTemplate: false,
    stages: [],
    slotMeta: new Map(),
    orderedSlotIndexes: [],
    imageSlotIndexes: [],
    hiddenIndexes,
    hasListeningSplit: false,
    listening2bSlotIndexes: [],
    listening2cSlotIndexes: [],
    chapterTimestamps,
  };

  if (!instructions.trim() || !layout || layout.slots.size === 0) {
    return emptyModel;
  }

  const blocks = parseVideoWorksheetMarkdown(instructions);
  const stages: StudentVideoStage[] = [];
  const imageSlotIndexes: number[] = [];
  const slotMeta = new Map<number, StudentVideoSlotMeta>();
  const listening2bSlotIndexes: number[] = [];
  const listening2cSlotIndexes: number[] = [];
  let hasListeningSplit = false;

  let currentStageNum: number | null = null;
  let currentStage: StudentVideoStage | null = null;
  let currentSubLetter: string | null = null;
  let currentSub: StudentVideoSubSection | null = null;
  let pendingInstructions: string[] = [];
  let explicitReasonBank: string[] = [];
  let lastImageSlotIndexes: number[] = [];

  const ensureStage = (title: string, stageNum: number): StudentVideoStage => {
    const stage: StudentVideoStage = {
      id: `stage-${stageNum}`,
      number: stageNum,
      shortTitle: formatStageShortTitle(title, stageNum),
      fullTitle: title,
      slotIndexes: [],
      subSections: [],
    };
    stages.push(stage);
    currentStage = stage;
    currentStageNum = stageNum;
    currentSub = null;
    currentSubLetter = null;
    return stage;
  };

  const ensureSubSection = (letter: string | null, title: string): StudentVideoSubSection => {
    const stage = currentStage ?? ensureStage('Nội dung bài tập', stages.length + 1);
    const label =
      currentStageNum != null && letter
        ? `${currentStageNum}${letter}`
        : letter
          ? letter
          : stage.subSections.length === 0
            ? 'Chung'
            : `${stage.subSections.length + 1}`;
    if (currentSub && currentSub.blocks.length === 0) {
      if (currentSub.label !== label && letter && currentSubLetter && currentSub.label !== 'Chung') {
        const rangeMatch = /^(\d*[a-h])(?:–([a-h]))?$/i.exec(currentSub.label);
        if (rangeMatch) {
          currentSub.label = `${rangeMatch[1]}–${letter}`;
          currentSub.title = `${currentSub.title}\n${title}`;
        } else {
          currentSub.label = label;
          currentSub.title = title;
        }
      }
      return currentSub;
    }
    const sub: StudentVideoSubSection = {
      id: `${stage.id}-sub-${letter ?? stage.subSections.length + 1}`,
      label,
      title,
      slotIndexes: [],
      blocks: [],
    };
    stage.subSections.push(sub);
    currentSub = sub;
    return sub;
  };

  const recordSlotMeta = (
    slotIndex: number,
    stage: StudentVideoStage,
    subLabel: string,
    label: string,
    extra?: Partial<Pick<StudentVideoSlotMeta, 'listeningPass' | 'entitySlotIndex' | 'entityName'>>
  ) => {
    if (hiddenSet.has(slotIndex)) return;
    slotMeta.set(slotIndex, {
      slotIndex,
      stageId: stage.id,
      stageIndex: stages.indexOf(stage),
      stageTitle: stage.shortTitle,
      subLabel,
      label: label || `Câu ${slotIndex + 1}`,
      ...extra,
    });
  };

  const pushBlock = (sub: StudentVideoSubSection, block: StudentVideoTemplateBlock) => {
    const visibleSlots = block.slotIndexes.filter((idx) => !hiddenSet.has(idx));
    if (visibleSlots.length === 0) return;
    const stage = currentStage!;
    sub.blocks.push({ ...block, slotIndexes: visibleSlots });
    for (const idx of visibleSlots) {
      if (!sub.slotIndexes.includes(idx)) sub.slotIndexes.push(idx);
      if (!stage.slotIndexes.includes(idx)) stage.slotIndexes.push(idx);
    }
  };

  let pendingImages: StudentImagePredictionItem[] = [];
  const flushImages = () => {
    if (pendingImages.length === 0) return;
    const visible = pendingImages.filter((it) => !hiddenSet.has(it.slotIndex));
    const instructionText = pendingInstructions.join('\n').trim() || undefined;
    pendingInstructions = [];
    if (visible.length > 0) {
      const sub = currentSub ?? ensureSubSection(currentSubLetter, 'Dự đoán từ hình ảnh');
      const stage = currentStage!;
      for (const it of visible) {
        if (!imageSlotIndexes.includes(it.slotIndex)) imageSlotIndexes.push(it.slotIndex);
        if (!lastImageSlotIndexes.includes(it.slotIndex)) lastImageSlotIndexes.push(it.slotIndex);
        recordSlotMeta(it.slotIndex, stage, sub.label, it.label);
      }
      pushBlock(sub, {
        id: `img-${sub.id}-${sub.blocks.length}`,
        kind: 'image_gallery',
        instructionText,
        slotIndexes: visible.map((it) => it.slotIndex),
        imageItems: visible,
      });
    }
    pendingImages = [];
  };

  const flushLineRun = (
    items: Array<{ slotIndex: number; promptText: string }>,
    sub: StudentVideoSubSection,
    blockKey: string
  ) => {
    const visible = items.filter((it) => !hiddenSet.has(it.slotIndex));
    if (visible.length === 0) return;
    const instructionLines = [...pendingInstructions];
    const instructionText = instructionLines.join('\n').trim() || undefined;
    pendingInstructions = [];
    const stage = currentStage!;

    // 1. Check inline binary slash choices (e.g. 1c: give / do your time)
    const parsedChoices = visible.map((it) => parseInlineChoiceLine(it.promptText, it.slotIndex));
    if (visible.length >= 2 && parsedChoices.every((c): c is StudentInlineChoice => c !== null)) {
      for (const c of parsedChoices) {
        recordSlotMeta(c.slotIndex, stage, sub.label, c.rawPrompt);
      }
      pushBlock(sub, {
        id: `${blockKey}-choice`,
        kind: 'underline_choice',
        instructionText,
        slotIndexes: visible.map((it) => it.slotIndex),
        choiceItems: parsedChoices,
      });
      return;
    }

    // 2. Check compact blank fill-in lines (e.g. 2d: numbers with units outside box)
    const parsedBlanks = visible.map((it) =>
      extractNumericBlankParts(it.promptText, it.slotIndex, `${sub.title} ${instructionText ?? ''}`)
    );
    if (visible.length >= 2 && parsedBlanks.every((b): b is StudentNumericBlankItem => b !== null)) {
      for (const b of parsedBlanks) {
        recordSlotMeta(b.slotIndex, stage, sub.label, b.rawPrompt);
      }
      pushBlock(sub, {
        id: `${blockKey}-numeric`,
        kind: 'numeric_blank',
        instructionText,
        slotIndexes: visible.map((it) => it.slotIndex),
        numericItems: parsedBlanks,
      });
      return;
    }

    // 3. Check 2a Prediction Recall (e.g. "Were your answers in 1b correct?")
    if (
      visible.length === 1 &&
      lastImageSlotIndexes.length > 0 &&
      /(?:1b|picture|tranh|hình ảnh|prediction|dự đoán)/i.test(visible[0].promptText)
    ) {
      const item = splitNumberPrefix(visible[0].promptText);
      recordSlotMeta(visible[0].slotIndex, stage, sub.label, item.body);
      pushBlock(sub, {
        id: `${blockKey}-recall`,
        kind: 'prediction_recall',
        instructionText,
        slotIndexes: [visible[0].slotIndex],
        recallSourceSlotIndexes: [...lastImageSlotIndexes],
        openItems: [{ slotIndex: visible[0].slotIndex, numberLabel: item.numberLabel, promptText: item.body }],
      });
      return;
    }

    // 4. Check Project Planner canvas (e.g. 3a: My Charity Project)
    const openItems: StudentOpenItem[] = visible.map((it) => {
      const parsed = splitNumberPrefix(it.promptText);
      return {
        slotIndex: it.slotIndex,
        numberLabel: parsed.numberLabel,
        promptText: parsed.body,
      };
    });
    const projectTitle =
      visible.length >= 3 && stage.number >= 3
        ? detectProjectPlannerTitle([sub.title, ...instructionLines], openItems)
        : null;
    if (projectTitle) {
      for (const it of openItems) {
        recordSlotMeta(it.slotIndex, stage, sub.label, it.promptText);
      }
      pushBlock(sub, {
        id: `${blockKey}-planner`,
        kind: 'project_planner',
        instructionText,
        slotIndexes: openItems.map((it) => it.slotIndex),
        projectTitle,
        projectItems: openItems,
      });
      return;
    }

    // 5. Default: auto-growing open textareas
    for (const it of openItems) {
      recordSlotMeta(it.slotIndex, stage, sub.label, it.promptText);
    }
    pushBlock(sub, {
      id: `${blockKey}-open`,
      kind: 'open_auto',
      instructionText,
      slotIndexes: openItems.map((it) => it.slotIndex),
      openItems,
    });
  };

  blocks.forEach((block: VideoMarkdownBlock, bIdx: number) => {
    if (block.kind === 'heading') {
      flushImages();
      const title = cleanDisplayText(block.text);
      const secNum = detectTopSectionHeading(block.text);
      if (secNum !== null) {
        pendingInstructions = [];
        ensureStage(title, secNum);
      } else {
        const subMatch = detectSubHeading(block.text, currentSubLetter);
        if (subMatch) {
          currentSubLetter = subMatch.letter;
          ensureSubSection(subMatch.letter, subMatch.label);
          pendingInstructions = [];
        } else {
          ensureStage(title, stages.length + 1);
        }
      }
      const hSlots = layout.slots.get(worksheetAnchor.heading(bIdx));
      if (hSlots?.length) {
        const sub = currentSub ?? ensureSubSection(currentSubLetter, title);
        flushLineRun(
          hSlots.map((s) => ({ slotIndex: s.index, promptText: title })),
          sub,
          `hd-${bIdx}`
        );
      }
      return;
    }

    if (block.kind === 'image') {
      const slots = layout.slots.get(worksheetAnchor.image(bIdx));
      if (slots?.length) {
        for (const s of slots) {
          pendingImages.push({
            slotIndex: s.index,
            imageSrc: block.src,
            imageAlt: block.alt || `Picture ${s.index + 1}`,
            label: block.alt || `Picture ${s.index + 1}`,
            caption: block.alt || `Picture ${s.index + 1}`,
          });
        }
      }
      return;
    }

    if (block.kind === 'paragraph') {
      const lines = block.text.split('\n');
      const run: Array<{ slotIndex: number; promptText: string }> = [];
      lines.forEach((line, lIdx) => {
        const anchor = worksheetAnchor.line(bIdx, lIdx);
        const slots = layout.slots.get(anchor);
        if (!slots || slots.length === 0) {
          const clean = cleanDisplayText(line);
          if (!clean || /^\[\[answer(?::\d+(?::image)?)?\]\]$/.test(line.trim())) return;
          if (run.length > 0) {
            const sub = currentSub ?? ensureSubSection(currentSubLetter, clean);
            flushLineRun(run.splice(0, run.length), sub, `p-${bIdx}-${lIdx}`);
          }
          flushImages();
          const subMatch = detectSubHeading(line, currentSubLetter);
          if (subMatch) {
            currentSubLetter = subMatch.letter;
            ensureSubSection(subMatch.letter, subMatch.label);
            pendingInstructions = [];
          } else {
            pendingInstructions.push(clean);
          }
          return;
        }
        flushImages();
        const inlineSubMatch = detectSubHeading(line, currentSubLetter);
        if (inlineSubMatch) {
          if (run.length > 0) {
            const prevSub = currentSub ?? ensureSubSection(currentSubLetter, inlineSubMatch.label);
            flushLineRun(run.splice(0, run.length), prevSub, `p-${bIdx}-${lIdx}-pre`);
          }
          currentSubLetter = inlineSubMatch.letter;
          ensureSubSection(inlineSubMatch.letter, inlineSubMatch.label);
          pendingInstructions = [];
        }
        const promptText = cleanDisplayText(line);
        for (const s of slots) {
          run.push({ slotIndex: s.index, promptText: promptText || s.label });
        }
      });
      if (run.length > 0) {
        const sub = currentSub ?? ensureSubSection(currentSubLetter, 'Câu hỏi');
        flushLineRun(run, sub, `p-${bIdx}`);
      }
      return;
    }

    if (block.kind === 'list') {
      flushImages();
      const hasAnySlot = block.items.some(
        (_item, iIdx) => (layout.slots.get(worksheetAnchor.item(bIdx, iIdx))?.length ?? 0) > 0
      );
      if (!hasAnySlot) {
        // Store un-slotted bullet list as optional reason word bank for a following listening table
        const cleanItems = block.items.map((it) => cleanDisplayText(it.text)).filter(Boolean);
        if (cleanItems.length >= 2 && cleanItems.length <= 8) {
          explicitReasonBank = cleanItems;
        }
        return;
      }
      const run: Array<{ slotIndex: number; promptText: string }> = [];
      block.items.forEach((item, iIdx) => {
        const slots = layout.slots.get(worksheetAnchor.item(bIdx, iIdx));
        if (!slots?.length) return;
        const promptText = cleanDisplayText(item.text);
        for (const s of slots) {
          run.push({ slotIndex: s.index, promptText: promptText || s.label });
        }
      });
      if (run.length > 0) {
        const sub = currentSub ?? ensureSubSection(currentSubLetter, 'Câu hỏi');
        flushLineRun(run, sub, `l-${bIdx}`);
      }
      return;
    }

    if (block.kind === 'table') {
      flushImages();
      const sub = currentSub ?? ensureSubSection(currentSubLetter, 'Bảng nghe');
      const stage = currentStage!;
      const colHeaders = block.columns.map(cleanDisplayText);
      const colSlots = block.columns.map((_, cIdx) =>
        block.rows.flatMap((_row, rIdx) =>
          (layout.slots.get(worksheetAnchor.cell(bIdx, rIdx, cIdx)) ?? [])
            .map((s) => s.index)
            .filter((idx) => !hiddenSet.has(idx))
        )
      );
      const activeSlotCols = colSlots
        .map((slots, cIdx) => ({ cIdx, slots }))
        .filter((entry) => entry.slots.length > 0);
      const entityColIdx = colSlots.findIndex((slots) => slots.length === 0);

      // Split 3-column listening table (entity + col1 + col2) into 2 dedicated listening passes
      if (entityColIdx === 0 && activeSlotCols.length === 2) {
        const col1 = activeSlotCols[0];
        const col2 = activeSlotCols[1];
        const entityNames = block.rows.map((row) => cleanDisplayText(row[0] ?? ''));
        const reasonBank =
          explicitReasonBank.length > 0
            ? explicitReasonBank
            : isClassicMoneyReasonTable(colHeaders, entityNames)
              ? MONEY_TEXTBOOK_REASON_BANK
              : [];
        explicitReasonBank = [];
        hasListeningSplit = true;

        const titleLines = sub.title.split('\n').map((l) => l.trim()).filter(Boolean);
        const guide2b = titleLines[0] || pendingInstructions[0];
        const guide2c = titleLines[1] || pendingInstructions[1];
        pendingInstructions = [];

        const entities2b: StudentListeningEntity2b[] = [];
        const entities2c: StudentListeningEntity2c[] = [];

        block.rows.forEach((row, rIdx) => {
          const { numberLabel, name } = stripEntityNumber(row[0] ?? `Mục ${rIdx + 1}`);
          const s1 = (layout.slots.get(worksheetAnchor.cell(bIdx, rIdx, col1.cIdx)) ?? [])
            .map((s) => s.index)
            .filter((idx) => !hiddenSet.has(idx));
          for (const slotIndex of s1) {
            listening2bSlotIndexes.push(slotIndex);
            recordSlotMeta(slotIndex, stage, '2b', name, {
              listeningPass: '2b',
              entitySlotIndex: slotIndex,
              entityName: name,
            });
            entities2b.push({
              slotIndex,
              numberLabel: numberLabel || String(slotIndex + 1),
              entityName: name,
              options: reasonBank,
              hasOptionBank: reasonBank.length > 0,
            });
          }

          const s2 = (layout.slots.get(worksheetAnchor.cell(bIdx, rIdx, col2.cIdx)) ?? [])
            .map((s) => s.index)
            .filter((idx) => !hiddenSet.has(idx));
          if (s2.length > 0) {
            for (const slotIndex of s2) {
              listening2cSlotIndexes.push(slotIndex);
              recordSlotMeta(slotIndex, stage, '2c', name, {
                listeningPass: '2c',
                entitySlotIndex: s2[0],
                entityName: name,
              });
            }
            entities2c.push({
              entityName: name,
              numberLabel: numberLabel || String(rIdx + 1),
              slotIndexes: s2,
              segments: buildCellSegments(row[col2.cIdx] ?? '', s2),
            });
          }
        });

        pushBlock(sub, {
          id: `tbl-${bIdx}-2b`,
          kind: 'listening_split_2b',
          slotIndexes: entities2b.map((e) => e.slotIndex),
          listening2bTitle: 'Why do they raise money?',
          listening2bGuide:
            reasonBank.length > 0
              ? 'Nghe và chọn một hoặc nhiều lý do cho từng người hoặc tổ chức.'
              : guide2b || 'Nghe và chọn hoặc ghi lý do cho từng nhân vật / tổ chức.',
          listeningGuideEn: reasonBank.length > 0
            ? 'Listen and choose one or more reasons for each person or organisation.'
            : guide2b ? undefined : 'Listen and choose or write a reason for each person or organisation.',
          listening2bEntities: entities2b,
          listening2bOptions: reasonBank,
        });

        const details = entities2c.flatMap(e => e.slotIndexes).length;
        pushBlock(sub, {
          id: `tbl-${bIdx}-2c`,
          kind: 'listening_split_2c',
          slotIndexes: entities2c.flatMap((e) => e.slotIndexes),
          listening2cTitle: 'What else did you hear?',
          listening2cGuide: details
            ? `Nghe lại và điền ${details} chi tiết còn thiếu.`
            : guide2c || 'Nghe lại và điền các chi tiết còn thiếu.',
          listeningGuideEn: details
            ? `Listen again and fill in the ${details === 1 ? 'missing detail' : details + ' missing details'}.`
            : guide2c ? undefined : 'Listen again and fill in the missing details.',
          listening2cEntities: entities2c,
        });
        return;
      }

      // Generic responsive entity card table for any other table shape
      const instructionText = pendingInstructions.join('\n').trim() || undefined;
      pendingInstructions = [];
      const allSlots: number[] = [];
      const genericEntities: StudentGenericTableEntity[] = block.rows.map((row, rIdx) => {
        const entityRaw = entityColIdx >= 0 ? row[entityColIdx] ?? '' : `Mục ${rIdx + 1}`;
        const { name } = stripEntityNumber(entityRaw);
        const cells = row
          .map((cellText, cIdx) => {
            if (cIdx === entityColIdx) return null;
            const slotIndexes = (layout.slots.get(worksheetAnchor.cell(bIdx, rIdx, cIdx)) ?? [])
              .map((s) => s.index)
              .filter((idx) => !hiddenSet.has(idx));
            for (const slotIndex of slotIndexes) {
              allSlots.push(slotIndex);
              recordSlotMeta(slotIndex, stage, sub.label, `${name} · ${colHeaders[cIdx] ?? ''}`);
            }
            return {
              columnHeader: colHeaders[cIdx] ?? `Cột ${cIdx + 1}`,
              rawText: cleanDisplayText(cellText),
              slotIndexes,
              segments: buildCellSegments(cellText, slotIndexes),
            };
          })
          .filter((cell): cell is NonNullable<typeof cell> => cell !== null);
        return { entityName: name || `Mục ${rIdx + 1}`, rowIndex: rIdx, cells };
      });
      pushBlock(sub, {
        id: `tbl-${bIdx}-generic`,
        kind: 'generic_entity_table',
        instructionText,
        slotIndexes: allSlots,
        genericTableEntities: genericEntities,
      });
    }
  });

  flushImages();

  const nonEmptyStages = stages.filter((stage) => stage.slotIndexes.length > 0);
  const orderedSlotIndexes = nonEmptyStages.flatMap((stage) => stage.slotIndexes);
  const isStructuredTemplate = nonEmptyStages.length >= 2 && orderedSlotIndexes.length > 0;

  return {
    isStructuredTemplate,
    stages: nonEmptyStages,
    slotMeta,
    orderedSlotIndexes,
    imageSlotIndexes,
    hiddenIndexes,
    hasListeningSplit,
    listening2bSlotIndexes,
    listening2cSlotIndexes,
    chapterTimestamps,
  };
}

/** Reads saved playback position in seconds for a specific student + worksheet. */
export function readVideoPlaybackPosition(
  studentId: string,
  assignmentId: string
): number {
  try {
    const key = `${PLAYBACK_POS_PREFIX}${encodeURIComponent(studentId)}:${encodeURIComponent(assignmentId)}`;
    const raw = localStorage.getItem(key);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { time?: number; updatedAt?: number } | null;
    if (
      !parsed ||
      typeof parsed.time !== 'number' ||
      !Number.isFinite(parsed.time) ||
      parsed.time <= 0 ||
      typeof parsed.updatedAt !== 'number' ||
      Date.now() - parsed.updatedAt > PLAYBACK_POS_TTL_MS
    ) {
      return 0;
    }
    return parsed.time;
  } catch {
    return 0;
  }
}

/** Saves playback position in seconds for a specific student + worksheet. */
export function storeVideoPlaybackPosition(
  studentId: string,
  assignmentId: string,
  seconds: number
): void {
  try {
    if (!Number.isFinite(seconds) || seconds < 0) return;
    const key = `${PLAYBACK_POS_PREFIX}${encodeURIComponent(studentId)}:${encodeURIComponent(assignmentId)}`;
    if (seconds < 1) {
      localStorage.removeItem(key);
      return;
    }
    localStorage.setItem(key, JSON.stringify({ time: seconds, updatedAt: Date.now() }));
  } catch {
    // Ignore quota or privacy-mode storage errors
  }
}
