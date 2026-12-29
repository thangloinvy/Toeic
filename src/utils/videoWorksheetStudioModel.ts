import { videoPrompt } from './videoTrueFalse';
import type { VideoWorksheetGradeStatus } from '../types/videoWorksheet';
import type { SubmissionGradingSummary } from './videoWorksheetGrading';
import {
  splitWorksheetBlanks,
  stripWorksheetAnswerMarker,
  worksheetAnchor,
  type InlineAnswerLayout,
} from './videoWorksheetInlineAnswers';
import { parseVideoWorksheetMarkdown, type VideoMarkdownBlock } from './videoWorksheetMarkdown';

export type VideoStudioBlockMode =
  | 'image_prediction'
  | 'vocab_table'
  | 'listening_table'
  | 'creative_paper';

export interface VideoStudioImageItem {
  slotIndex: number;
  imageSrc: string | null;
  imageAlt: string;
  label: string;
}

export interface VideoStudioVocabItem {
  slotIndex: number;
  promptText: string;
}

export interface VideoStudioTableCell {
  rawText: string;
  slotIndexes: number[];
  fragments: string[];
  placement: 'blank' | 'after' | 'none';
}

export interface VideoStudioListeningTable {
  columns: string[];
  rows: VideoStudioTableCell[][];
  slotIndexes: number[];
}

export interface VideoStudioCreativeItem {
  slotIndex: number;
  promptText: string;
}

export interface VideoStudioBlock {
  id: string;
  mode: VideoStudioBlockMode;
  subLabel: string | null;
  instructionText?: string;
  slotIndexes: number[];
  imageItems?: VideoStudioImageItem[];
  vocabItems?: VideoStudioVocabItem[];
  table?: VideoStudioListeningTable;
  creativeItems?: VideoStudioCreativeItem[];
}

export interface VideoStudioSubSection {
  id: string;
  label: string;
  title: string;
  slotIndexes: number[];
  blocks: VideoStudioBlock[];
}

export interface VideoStudioSection {
  id: string;
  title: string;
  slotIndexes: number[];
  subSections: VideoStudioSubSection[];
}

export interface VideoWorksheetStudioModel {
  sections: VideoStudioSection[];
  imageSlotIndexes: Set<number>;
  hiddenIndexes: number[];
  hasStructuredLayout: boolean;
}

export function formatVideoTimestamp(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return '00:00';
  }
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function parseVideoTimestamp(raw: string | null | undefined): number | null {
  const clean = String(raw ?? '').trim();
  if (!clean) return null;
  if (/^\d+$/.test(clean)) {
    const n = Number(clean);
    return n >= 0 && n <= 86400 ? n : null;
  }
  const match = /^(?:(\d{1,2}):)?(\d{1,2}):([0-5]\d)$/.exec(clean);
  if (!match) return null;
  const h = match[1] ? Number(match[1]) : 0;
  const m = Number(match[2]);
  const s = Number(match[3]);
  const total = h * 3600 + m * 60 + s;
  return total >= 0 && total <= 86400 ? total : null;
}

function cleanDisplayText(raw: string): string {
  return videoPrompt(stripWorksheetAnswerMarker(raw)).statement
    .replace(/\[\[answer(?::[1-9]\d{0,2}(?::image)?)?\]\]/g, '')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/(?<!\*)\*([^*\n]+)\*/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .trim();
}

function detectTopSectionHeading(text: string): number | null {
  const cleaned = cleanDisplayText(text);
  const m = /^(?:(?:part|section|exercise|task|activity|phần|bài)\s+)?(\d{1,2})\b(?:\s*[.):\-–—]|\s+\S|$)/i.exec(
    cleaned
  );
  if (!m) return null;
  const num = Number(m[1]);
  return Number.isInteger(num) && num >= 1 && num <= 99 ? num : null;
}

function detectSubHeading(line: string, currentSub: string | null): { letter: string; label: string } | null {
  const cleaned = cleanDisplayText(line);
  if (!cleaned) return null;
  const punct = /^([a-h])\s*[.):\-–—]\s+(.+)$/i.exec(cleaned);
  if (punct) return { letter: punct[1].toLowerCase(), label: cleaned };
  const bare = /^([a-h])\s+[A-ZÀ-Ỹ0-9“"‘'(]/.exec(cleaned);
  if (bare) {
    const letter = bare[1];
    if (letter === 'a' && currentSub === null) return { letter, label: cleaned };
    if (currentSub && letter.charCodeAt(0) - currentSub.charCodeAt(0) >= 1 && letter.charCodeAt(0) - currentSub.charCodeAt(0) <= 2) {
      return { letter, label: cleaned };
    }
  }
  return null;
}

function isObjectiveQuickLine(
  slotIndex: number,
  promptText: string,
  summary: SubmissionGradingSummary
): boolean {
  const item = summary.items[slotIndex];
  if (!item) return false;
  if (item.kind === 'mcq') return true;
  if (item.gradingTier === 'exact' || item.gradingTier === 'variant') return true;
  // Detect slash-choice collocation lines even before answer keys are saved
  const clean = cleanDisplayText(promptText);
  if (clean.includes(' / ') && clean.split(/\s+/).length <= 10) return true;
  return false;
}

/**
 * Extracts all image-bound slot indexes from worksheet Markdown + resolved layout.
 */
export function extractImageSlotIndexes(
  instructions: string,
  layout: InlineAnswerLayout | null | undefined
): Set<number> {
  const set = new Set<number>();
  if (!instructions.trim() || !layout) return set;
  const blocks = parseVideoWorksheetMarkdown(instructions);
  blocks.forEach((block, b) => {
    if (block.kind === 'image') {
      const slots = layout.slots.get(worksheetAnchor.image(b));
      if (slots?.length) {
        for (const s of slots) set.add(s.index);
      }
    }
  });
  return set;
}

/**
 * Transforms worksheet Markdown + grading summary into the structured 3-column
 * Video Grading Studio model:
 * - Left outline sections & sub-sections (1a, 1b, 1c, 2a..2d, 3a..3b)
 * - 4 specialized grading views: image_prediction, vocab_table, listening_table, creative_paper
 */
export function buildVideoWorksheetStudioModel(params: {
  instructions: string;
  layout: InlineAnswerLayout | null | undefined;
  questions: readonly string[];
  summary: SubmissionGradingSummary;
  hiddenIndexes?: readonly number[];
}): VideoWorksheetStudioModel {
  const { instructions, layout, questions, summary } = params;
  const hiddenSet = new Set(params.hiddenIndexes ?? []);
  const hiddenIndexes = Array.from(hiddenSet)
    .filter((idx) => idx >= 0 && idx < questions.length)
    .sort((a, b) => a - b);

  // Fallback for legacy flat worksheets without inline answer layout
  if (!instructions.trim() || !layout || layout.slots.size === 0) {
    const visibleSlots = questions
      .map((_, idx) => idx)
      .filter((idx) => !hiddenSet.has(idx));
    return {
      sections: [
        {
          id: 'sec-default',
          title: 'Nội dung bài tập',
          slotIndexes: visibleSlots,
          subSections: [
            {
              id: 'sub-default',
              label: 'Tất cả',
              title: 'Danh sách câu hỏi',
              slotIndexes: visibleSlots,
              blocks: [
                {
                  id: 'blk-default',
                  mode: 'creative_paper',
                  subLabel: null,
                  slotIndexes: visibleSlots,
                  creativeItems: visibleSlots.map((idx) => ({
                    slotIndex: idx,
                    promptText: videoPrompt(questions[idx] ?? `Câu ${idx + 1}`).statement,
                  })),
                },
              ],
            },
          ],
        },
      ],
      imageSlotIndexes: new Set<number>(),
      hiddenIndexes,
      hasStructuredLayout: false,
    };
  }

  const blocks = parseVideoWorksheetMarkdown(instructions);
  const imageSlotIndexes = new Set<number>();
  const sections: VideoStudioSection[] = [];
  let currentSecNum: number | null = null;
  let currentSec: VideoStudioSection | null = null;
  let currentSubLetter: string | null = null;
  let currentSub: VideoStudioSubSection | null = null;
  let pendingInstructionLines: string[] = [];

  const ensureSection = (title: string, secNum?: number | null): VideoStudioSection => {
    const id = secNum != null ? `sec-${secNum}` : `sec-${sections.length + 1}`;
    const sec: VideoStudioSection = {
      id,
      title,
      slotIndexes: [],
      subSections: [],
    };
    sections.push(sec);
    currentSec = sec;
    currentSub = null;
    currentSubLetter = null;
    return sec;
  };

  const ensureSubSection = (letter: string | null, title: string): VideoStudioSubSection => {
    const sec = currentSec ?? ensureSection('Nội dung bài tập', null);
    const label =
      currentSecNum != null && letter
        ? `${currentSecNum}${letter}`
        : letter
          ? letter
          : sec.subSections.length === 0
            ? 'Chung'
            : `${sec.subSections.length + 1}`;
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
    const sub: VideoStudioSubSection = {
      id: `${sec.id}-sub-${letter ?? sec.subSections.length + 1}`,
      label,
      title,
      slotIndexes: [],
      blocks: [],
    };
    sec.subSections.push(sub);
    currentSub = sub;
    return sub;
  };

  const pushBlock = (sub: VideoStudioSubSection, block: VideoStudioBlock) => {
    const visibleSlots = block.slotIndexes.filter((idx) => !hiddenSet.has(idx));
    if (visibleSlots.length === 0) return;
    const normalizedBlock: VideoStudioBlock = { ...block, slotIndexes: visibleSlots };
    sub.blocks.push(normalizedBlock);
    for (const idx of visibleSlots) {
      if (!sub.slotIndexes.includes(idx)) sub.slotIndexes.push(idx);
      const sec = currentSec;
      if (sec && !sec.slotIndexes.includes(idx)) sec.slotIndexes.push(idx);
    }
  };

  const flushLineRun = (
    items: Array<{ slotIndex: number; promptText: string }>,
    sub: VideoStudioSubSection,
    blockKey: string
  ) => {
    const visible = items.filter((it) => !hiddenSet.has(it.slotIndex));
    if (visible.length === 0) return;
    const instructionText = pendingInstructionLines.join('\n').trim() || undefined;
    pendingInstructionLines = [];
    const objectiveCount = visible.filter((it) =>
      isObjectiveQuickLine(it.slotIndex, it.promptText, summary)
    ).length;
    if (visible.length >= 2 && objectiveCount === visible.length) {
      pushBlock(sub, {
        id: `${blockKey}-vocab`,
        mode: 'vocab_table',
        subLabel: sub.label,
        instructionText,
        slotIndexes: visible.map((it) => it.slotIndex),
        vocabItems: visible,
      });
    } else {
      pushBlock(sub, {
        id: `${blockKey}-creative`,
        mode: 'creative_paper',
        subLabel: sub.label,
        instructionText,
        slotIndexes: visible.map((it) => it.slotIndex),
        creativeItems: visible,
      });
    }
  };

  let pendingImageItems: VideoStudioImageItem[] = [];
  let pendingImageBlockId = '';
  const flushPendingImages = () => {
    if (pendingImageItems.length === 0) return;
    const sub = currentSub ?? ensureSubSection(currentSubLetter, 'Dự đoán hình ảnh');
    const visible = pendingImageItems.filter((it) => !hiddenSet.has(it.slotIndex));
    const instructionText = pendingInstructionLines.join('\n').trim() || undefined;
    pendingInstructionLines = [];
    if (visible.length > 0) {
      pushBlock(sub, {
        id: pendingImageBlockId || `img-${sub.blocks.length + 1}`,
        mode: 'image_prediction',
        subLabel: sub.label,
        instructionText,
        slotIndexes: visible.map((it) => it.slotIndex),
        imageItems: visible,
      });
    }
    pendingImageItems = [];
    pendingImageBlockId = '';
  };

  const handleParagraphOrListRun = (
    block: VideoMarkdownBlock,
    bIdx: number
  ) => {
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
            flushLineRun(run.splice(0, run.length), sub, `blk-${bIdx}-${lIdx}`);
          }
          flushPendingImages();
          const subMatch = detectSubHeading(line, currentSubLetter);
          if (subMatch) {
            currentSubLetter = subMatch.letter;
            ensureSubSection(subMatch.letter, subMatch.label);
            pendingInstructionLines = [];
          } else {
            pendingInstructionLines.push(clean);
          }
          return;
        }
        flushPendingImages();
        const inlineSubMatch = detectSubHeading(line, currentSubLetter);
        if (inlineSubMatch) {
          if (run.length > 0) {
            const prevSub = currentSub ?? ensureSubSection(currentSubLetter, inlineSubMatch.label);
            flushLineRun(run.splice(0, run.length), prevSub, `blk-${bIdx}-${lIdx}-pre`);
          }
          currentSubLetter = inlineSubMatch.letter;
          ensureSubSection(inlineSubMatch.letter, inlineSubMatch.label);
          pendingInstructionLines = [];
        }
        const promptText = cleanDisplayText(line);
        for (const s of slots) {
          run.push({ slotIndex: s.index, promptText: promptText || s.label });
        }
      });
      if (run.length > 0) {
        const sub = currentSub ?? ensureSubSection(currentSubLetter, 'Câu hỏi');
        flushLineRun(run, sub, `blk-${bIdx}`);
      }
      return;
    }

    if (block.kind === 'list') {
      flushPendingImages();
      const run: Array<{ slotIndex: number; promptText: string }> = [];
      block.items.forEach((item, iIdx) => {
        const slots = layout.slots.get(worksheetAnchor.item(bIdx, iIdx));
        if (!slots || slots.length === 0) return;
        const promptText = cleanDisplayText(item.text);
        for (const s of slots) {
          run.push({ slotIndex: s.index, promptText: promptText || s.label });
        }
      });
      if (run.length > 0) {
        const sub = currentSub ?? ensureSubSection(currentSubLetter, 'Câu hỏi');
        flushLineRun(run, sub, `lst-${bIdx}`);
      }
    }
  };

  blocks.forEach((block, bIdx) => {
    if (block.kind === 'heading') {
      flushPendingImages();
      const title = cleanDisplayText(block.text);
      const secNum = detectTopSectionHeading(block.text);
      if (secNum !== null) {
        currentSecNum = secNum;
        pendingInstructionLines = [];
        ensureSection(title, secNum);
      } else {
        const subMatch = detectSubHeading(block.text, currentSubLetter);
        if (subMatch) {
          currentSubLetter = subMatch.letter;
          ensureSubSection(subMatch.letter, subMatch.label);
          pendingInstructionLines = [];
        } else {
          ensureSection(title, null);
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
          imageSlotIndexes.add(s.index);
          if (!pendingImageBlockId) pendingImageBlockId = `img-${bIdx}`;
          pendingImageItems.push({
            slotIndex: s.index,
            imageSrc: block.src,
            imageAlt: block.alt || `Picture ${s.index + 1}`,
            label: block.alt || `Picture ${s.index + 1}`,
          });
        }
      }
      return;
    }

    if (block.kind === 'table') {
      flushPendingImages();
      const allTableSlots: number[] = [];
      const rows: VideoStudioTableCell[][] = block.rows.map((row, rIdx) =>
        row.map((cellText, cIdx) => {
          const cellSlots = layout.slots.get(worksheetAnchor.cell(bIdx, rIdx, cIdx)) ?? [];
          const slotIndexes = cellSlots.map((s) => s.index).filter((idx) => !hiddenSet.has(idx));
          allTableSlots.push(...slotIndexes);
          const stripped = stripWorksheetAnswerMarker(cellText);
          const placement: VideoStudioTableCell['placement'] =
            cellSlots.length === 0
              ? 'none'
              : cellSlots[0].placement === 'blank'
                ? 'blank'
                : 'after';
          return {
            rawText: cleanDisplayText(stripped),
            slotIndexes,
            fragments:
              placement === 'blank'
                ? splitWorksheetBlanks(stripped).map((f) => cleanDisplayText(f))
                : [cleanDisplayText(stripped)],
            placement,
          };
        })
      );

      if (allTableSlots.length > 0) {
        const sub = currentSub ?? ensureSubSection(currentSubLetter, 'Bảng thông tin');
        const instructionText = pendingInstructionLines.join('\n').trim() || undefined;
        pendingInstructionLines = [];
        pushBlock(sub, {
          id: `tbl-${bIdx}`,
          mode: 'listening_table',
          subLabel: sub.label,
          instructionText,
          slotIndexes: allTableSlots,
          table: {
            columns: block.columns.map((c) => cleanDisplayText(c)),
            rows,
            slotIndexes: allTableSlots,
          },
        });
      }
      return;
    }

    if (block.kind === 'paragraph' || block.kind === 'list') {
      handleParagraphOrListRun(block, bIdx);
    }
  });

  flushPendingImages();

  const nonEmptySections = sections
    .map((sec) => ({
      ...sec,
      subSections: sec.subSections.filter((sub) => sub.blocks.length > 0),
    }))
    .filter((sec) => sec.subSections.length > 0);

  return {
    sections: nonEmptySections,
    imageSlotIndexes,
    hiddenIndexes,
    hasStructuredLayout: nonEmptySections.length > 0,
  };
}

export interface VideoStudentPreviewItem {
  index: number;
  label: string;
  studentAnswer: string;
  correctedAnswer?: string;
  status: VideoWorksheetGradeStatus;
  kind: 'mcq' | 'open';
  note?: string;
  videoTimestamp?: number;
  referenceAnswer?: string;
}

export interface VideoStudentPreviewModel {
  studentName: string;
  worksheetTitle: string;
  mcqCorrect: number;
  mcqTotal: number;
  openGraded: number;
  openTotal: number;
  openPending: number;
  visibleCount: number;
  hiddenCount: number;
  overallFeedback: string | null;
  itemsWithCorrectionOrNote: VideoStudentPreviewItem[];
  allVisibleItems: VideoStudentPreviewItem[];
  visibleReferenceCount: number;
}

export function buildVideoStudentPreviewModel(params: {
  studentName: string;
  worksheetTitle: string;
  questions: readonly string[];
  answers: readonly string[];
  summary: SubmissionGradingSummary;
  overallFeedback: string;
  willConfirm: boolean;
}): VideoStudentPreviewModel {
  const { studentName, worksheetTitle, questions, answers, summary, overallFeedback, willConfirm } = params;
  const allVisibleItems: VideoStudentPreviewItem[] = [];
  let visibleReferenceCount = 0;

  for (const item of summary.items) {
    if (item.hidden) continue;
    const showRef =
      item.kind === 'mcq'
        ? Boolean(item.correctAnswer)
        : willConfirm && Boolean(item.correctAnswer);
    if (showRef) visibleReferenceCount += 1;

    allVisibleItems.push({
      index: item.index,
      label: videoPrompt(questions[item.index] ?? `Câu ${item.index + 1}`).statement,
      studentAnswer: answers[item.index] ?? '',
      correctedAnswer: item.correctedAnswer,
      status: item.status,
      kind: item.kind,
      note: item.note,
      videoTimestamp: item.videoTimestamp,
      referenceAnswer: showRef ? item.correctAnswer : undefined,
    });
  }

  const itemsWithCorrectionOrNote = allVisibleItems.filter(
    (it) => Boolean(it.correctedAnswer?.trim()) || Boolean(it.note?.trim()) || it.videoTimestamp !== undefined
  );

  return {
    studentName,
    worksheetTitle,
    mcqCorrect: summary.mcqCorrect,
    mcqTotal: summary.mcqTotal,
    openGraded: summary.openGraded,
    openTotal: summary.openTotal,
    openPending: summary.openPending,
    visibleCount: summary.visibleCount,
    hiddenCount: summary.hiddenCount,
    overallFeedback: overallFeedback.trim() || null,
    itemsWithCorrectionOrNote,
    allVisibleItems,
    visibleReferenceCount,
  };
}
