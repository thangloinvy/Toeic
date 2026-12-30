import type { VocabCardRecord } from '../types';
import type {
  ReadingSectionRecord,
  ReadingSubmissionRecord,
} from '../types/reading';
import {
  glossaryRows,
  parseReadingStoryBlocks,
  splitFootnoteHeadwordAndGloss,
} from './readingStoryParser';

import { getAttemptDateKey } from './transferMasteryEngine';

export const MIN_SESSIONS_FOR_WPM_TREND = 3;
export const MAX_PLAUSIBLE_READING_WPM = 600;

export type WpmTrendStatus =
  | 'insufficient_data'
  | 'improving'
  | 'stable'
  | 'declining';

export interface WpmTrendEvaluation {
  eligibleCount: number;
  ready: boolean;
  avgWpm: number;
  latestWpm: number;
  delta: number | null;
  status: WpmTrendStatus;
}

/**
 * Only concludes a WPM trend when at least MIN_SESSIONS_FOR_WPM_TREND (3)
 * eligible non-suspicious sessions are present.
 */
export function evaluateWpmTrend(wpmValues: readonly number[]): WpmTrendEvaluation {
  const eligible = wpmValues
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v > 0 && v <= MAX_PLAUSIBLE_READING_WPM);

  const eligibleCount = eligible.length;
  const avgWpm =
    eligibleCount > 0
      ? Math.round(eligible.reduce((sum, v) => sum + v, 0) / eligibleCount)
      : 0;
  const latestWpm = eligibleCount > 0 ? Math.round(eligible[eligibleCount - 1]) : 0;
  const ready = eligibleCount >= MIN_SESSIONS_FOR_WPM_TREND;
  const delta = ready ? Math.round(eligible[eligibleCount - 1] - eligible[0]) : null;

  let status: WpmTrendStatus = 'insufficient_data';
  if (ready && delta !== null) {
    if (delta >= 8) status = 'improving';
    else if (delta <= -8) status = 'declining';
    else status = 'stable';
  }

  return { eligibleCount, ready, avgWpm, latestWpm, delta, status };
}

export interface BookWpmAccuracyPoint {
  sectionId: string;
  shortLabel: string;
  title: string;
  wpm: number;
  accuracyPct: number | null;
  autoScore: number;
  autoTotal: number;
  wordCount: number;
  readingDurationSeconds: number;
  isCompleted: boolean;
  dateKey?: string | null;
}

export interface BookWpmAccuracySummary {
  points: BookWpmAccuracyPoint[];
  avgWpm: number;
  latestWpm: number;
  wpmDelta: number | null;
  wpmTrendReady: boolean;
  wpmTrendStatus: WpmTrendStatus;
  eligibleWpmCount: number;
  avgAccuracyPct: number | null;
  totalWordsRead: number;
  timedChaptersCount: number;
  completedCount: number;
}

function makeShortChapterLabel(title: string, idx: number): string {
  const ch = title.match(/chapter\s+(\d+)/i);
  if (ch) return `Ch.${ch[1]}`;
  if (/before|think ahead/i.test(title)) return 'Before';
  if (/after reading|discussion/i.test(title)) return 'After';
  if (/project/i.test(title)) return 'Project';
  if (/character|people in/i.test(title)) return 'Cast';
  const clean = title.trim();
  if (clean.length <= 10) return clean;
  return `#${idx + 1}`;
}

export function buildBookWpmAccuracySeries(
  sections: ReadingSectionRecord[],
  submissions: ReadingSubmissionRecord[],
  dateRange?: { startDate: string; endDate: string } | null
): BookWpmAccuracySummary {
  const sortedSections = [...sections].sort((a, b) => a.sort_order - b.sort_order);
  const subBySecId = new Map(submissions.map((s) => [s.section_id, s]));

  const points: BookWpmAccuracyPoint[] = [];
  const wpmValues: number[] = [];
  const accValues: number[] = [];
  let totalWordsRead = 0;
  let completedCount = 0;

  sortedSections.forEach((sec, idx) => {
    const sub = subBySecId.get(sec.id);
    const rawTs = sub?.submitted_at ?? sub?.reviewed_at ?? sub?.updated_at ?? null;
    const dateKey = rawTs ? getAttemptDateKey(rawTs) : null;
    if (dateRange && dateKey) {
      if (dateKey < dateRange.startDate || dateKey > dateRange.endDate) return;
    } else if (dateRange && !dateKey) {
      return;
    }

    const isCompleted =
      sub?.status === 'submitted' || sub?.status === 'reviewed';
    if (isCompleted) completedCount += 1;

    const wpm = Math.max(0, Number(sub?.reading_wpm ?? 0) || 0);
    const readingDurationSeconds = Math.max(
      0,
      Number(sub?.reading_duration_seconds ?? 0) || 0
    );
    const autoScore = Math.max(0, Number(sub?.auto_score ?? 0) || 0);
    const autoTotal = Math.max(0, Number(sub?.auto_total ?? 0) || 0);
    const accuracyPct =
      isCompleted && autoTotal > 0
        ? Math.min(100, Math.max(0, Math.round((autoScore / autoTotal) * 100)))
        : null;

    const wordCount = Math.max(0, Number(sec.word_count ?? 0) || 0);
    if ((isCompleted || wpm > 0) && wordCount > 0) {
      totalWordsRead += wordCount;
    }

    if (wpm > 0) wpmValues.push(wpm);
    if (accuracyPct !== null) accValues.push(accuracyPct);

    if (wpm > 0 || accuracyPct !== null || isCompleted) {
      points.push({
        sectionId: sec.id,
        shortLabel: makeShortChapterLabel(sec.title, idx),
        title: sec.title,
        wpm,
        accuracyPct,
        autoScore,
        autoTotal,
        wordCount,
        readingDurationSeconds,
        isCompleted,
        dateKey,
      });
    }
  });

  const trend = evaluateWpmTrend(wpmValues);
  const avgAccuracyPct =
    accValues.length > 0
      ? Math.round(accValues.reduce((s, v) => s + v, 0) / accValues.length)
      : null;

  return {
    points,
    avgWpm: trend.avgWpm,
    latestWpm: trend.latestWpm,
    wpmDelta: trend.delta,
    wpmTrendReady: trend.ready,
    wpmTrendStatus: trend.status,
    eligibleWpmCount: trend.eligibleCount,
    avgAccuracyPct,
    totalWordsRead,
    timedChaptersCount: wpmValues.length,
    completedCount,
  };
}

export interface BookVaultWordEntry {
  id: string;
  word: string;
  meaning: string;
  exampleSentence: string;
  sectionId: string;
  sectionTitle: string;
  sourceLabel: string;
  origin: 'book_footnote' | 'student_saved';
  isSavedInFlashcards: boolean;
}

function stripMarkupInline(raw: string): string {
  return String(raw ?? '')
    .replace(/<(?:sup|sub)\b[^>]*>[\s\S]*?<\/(?:sup|sub)>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function findExampleSentenceForWord(
  paragraphTexts: string[],
  headword: string
): string {
  const cleanHead = headword.trim().toLowerCase();
  if (!cleanHead) return '';
  const rootToken = cleanHead.replace(/^to\s+/, '').split(/\s+/)[0] ?? cleanHead;
  if (!rootToken) return '';

  for (const p of paragraphTexts) {
    const plain = stripMarkupInline(p);
    if (!plain) continue;
    const sentences = plain.split(/(?<=[.!?])\s+/);
    const hit = sentences.find((s) =>
      s.toLowerCase().includes(rootToken)
    );
    if (hit && hit.length >= 10) {
      return hit.trim().slice(0, 220);
    }
  }
  return '';
}

export function extractBookGlossaryEntries(
  bookTitle: string,
  sections: ReadingSectionRecord[],
  studentVocabCards: VocabCardRecord[] = []
): BookVaultWordEntry[] {
  const sortedSections = [...sections].sort((a, b) => a.sort_order - b.sort_order);
  const savedWordsLower = new Set(
    studentVocabCards
      .map((c) => c.word.trim().toLowerCase())
      .filter(Boolean)
  );

  const seenKey = new Set<string>();
  const entries: BookVaultWordEntry[] = [];

  for (const sec of sortedSections) {
    const md = sec.content_markdown ?? '';
    if (!md.trim()) continue;

    const blocks = parseReadingStoryBlocks(md);
    const paragraphTexts = blocks
      .filter((b) => b.kind === 'paragraph')
      .map((b) => (b.kind === 'paragraph' ? b.text : ''));

    for (const blk of blocks) {
      const terms = blk.kind === 'footnote_group' ? blk.items.map(item => {
        const { headword, gloss } = splitFootnoteHeadwordAndGloss(item.text);
        return { word: headword, meaning: gloss || item.text };
      }) : sec.is_unlocked ? glossaryRows(sec, blk) ?? [] : [];
      for (const { word, meaning } of terms) {
        const cleanWord = word.trim();
        const key = cleanWord.toLowerCase();
        if (!cleanWord || seenKey.has(key)) continue;
        seenKey.add(key);

        const example = findExampleSentenceForWord(paragraphTexts, cleanWord);
        entries.push({
          id: `fn-${sec.id}-${key}`,
          word: cleanWord,
          meaning,
          exampleSentence: example,
          sectionId: sec.id,
          sectionTitle: sec.title,
          sourceLabel: `${bookTitle} • ${sec.title}`,
          origin: 'book_footnote',
          isSavedInFlashcards: savedWordsLower.has(key),
        });
      }
    }
  }

  // Append student's own saved cards referencing this book (if not already in book footnotes)
  const bookTitleLower = bookTitle.trim().toLowerCase();
  if (bookTitleLower) {
    for (const card of studentVocabCards) {
      const srcLower = (card.source_label ?? '').toLowerCase();
      if (!srcLower.includes(bookTitleLower)) continue;
      const cleanWord = card.word.trim();
      const key = cleanWord.toLowerCase();
      if (!cleanWord || seenKey.has(key)) continue;
      seenKey.add(key);

      entries.push({
        id: `card-${card.id}`,
        word: cleanWord,
        meaning: card.toeic_meaning || card.common_trap_meaning || '',
        exampleSentence: card.example_sentence || '',
        sectionId: '',
        sectionTitle: card.source_label || bookTitle,
        sourceLabel: card.source_label || bookTitle,
        origin: 'student_saved',
        isSavedInFlashcards: true,
      });
    }
  }

  return entries;
}

export function pickQuickWarmupWords(
  entries: BookVaultWordEntry[],
  currentSectionId?: string | null,
  maxCount = 5
): BookVaultWordEntry[] {
  if (entries.length === 0 || maxCount <= 0) return [];

  const scored = entries.map((e, index) => {
    let priority = 0;
    if (!e.isSavedInFlashcards) priority += 10;
    if (currentSectionId && e.sectionId === currentSectionId) priority += 5;
    if (e.exampleSentence) priority += 2;
    return { entry: e, priority, index };
  });

  scored.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return a.index - b.index;
  });

  return scored.slice(0, maxCount).map((s) => s.entry);
}
