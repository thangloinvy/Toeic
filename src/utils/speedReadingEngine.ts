import type {
  CefrLevel,
  SpeedReadingComprehensionQuestion,
  SpeedReadingEnabledModes,
  SpeedReadingModeId,
  SpeedReadingPacerConfig,
  SpeedReadingScanItem,
  SpeedReadingTrack,
} from '../types';

export interface SpeedReadingSentence {
  index: number;
  paragraphIndex: number;
  text: string;
  wordCount: number;
}

export interface SpeedReadingChunk {
  index: number;
  paragraphIndex: number;
  text: string;
  wordCount: number;
  endsSentence: boolean;
}

export interface FluencyEvaluation {
  zone: 'suspicious' | 'slow_down' | 'green' | 'speed_up' | 'keep_practicing';
  title: string;
  feedback: string;
  badgeClass: string;
}

export interface ParsedSpeedReadingDraft {
  title: string;
  topic: string;
  cefr_level: CefrLevel;
  track: SpeedReadingTrack;
  passage_text: string;
  word_count: number;
  comprehension_questions: SpeedReadingComprehensionQuestion[];
  scan_items: SpeedReadingScanItem[];
  warnings: string[];
  hasExplicitTitle?: boolean;
  hasExplicitTopic?: boolean;
  hasExplicitCefr?: boolean;
  hasExplicitTrack?: boolean;
  answerKeyAppliedCount?: number;
}

const ABBREVIATIONS = new Set([
  'mr.',
  'mrs.',
  'ms.',
  'dr.',
  'prof.',
  'sr.',
  'jr.',
  'st.',
  'vs.',
  'etc.',
  'e.g.',
  'i.e.',
  'u.s.',
  'u.k.',
  'a.m.',
  'p.m.',
  'no.',
  'vol.',
  'fig.',
]);

const BOUNDARY_SPLIT_WORDS = new Set([
  'in',
  'on',
  'at',
  'by',
  'for',
  'from',
  'to',
  'with',
  'without',
  'through',
  'during',
  'before',
  'after',
  'because',
  'although',
  'though',
  'while',
  'when',
  'where',
  'which',
  'that',
  'who',
  'and',
  'but',
  'or',
  'so',
  'yet',
  'however',
  'therefore',
]);

/**
 * Counts standard English words in a passage cleanly.
 */
export function countEnglishWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  const tokens = cleaned.match(/[A-Za-z0-9]+(?:(?:['’\-]|[.](?=[A-Za-z0-9]))[A-Za-z0-9]+)*/g);
  return tokens ? tokens.length : 0;
}

/**
 * Splits multi-paragraph text into numbered sentences while protecting common
 * English abbreviations (Mr., Dr., U.S., e.g., i.e.) and decimal numbers.
 */
export function splitIntoSentences(text: string): SpeedReadingSentence[] {
  const paragraphs = text
    .split(/\n\s*\n+|\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const sentences: SpeedReadingSentence[] = [];
  let globalIdx = 0;

  paragraphs.forEach((paragraph, pIdx) => {
    const words = paragraph.split(/\s+/).filter(Boolean);
    let currentWords: string[] = [];

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      currentWords.push(w);

      const lowerClean = w.replace(/["'”’)\]]+$/g, '').toLowerCase();
      const endsWithPunct = /[.!?]["'”’)\]]*$/.test(w);
      const isDecimal = /^\d+\.\d+[,.]?$/.test(w);
      const isAbbrev = ABBREVIATIONS.has(lowerClean);
      const isLastWord = i === words.length - 1;

      if ((endsWithPunct && !isAbbrev && !isDecimal) || isLastWord) {
        const sentenceText = currentWords.join(' ').trim();
        if (sentenceText) {
          sentences.push({
            index: globalIdx++,
            paragraphIndex: pIdx,
            text: sentenceText,
            wordCount: countEnglishWords(sentenceText),
          });
        }
        currentWords = [];
      }
    }
  });

  return sentences;
}

/**
 * Segments passage into natural 3-5 word semantic chunks for Guided Pacer eye training.
 * Uses punctuation, prepositions, and conjunctions as natural phrase breaks.
 */
export function segmentIntoSemanticChunks(
  text: string,
  customChunks?: string[] | null
): SpeedReadingChunk[] {
  if (customChunks && customChunks.length > 0) {
    return customChunks
      .map((chunk, idx) => {
        const clean = chunk.trim();
        return {
          index: idx,
          paragraphIndex: 0,
          text: clean,
          wordCount: Math.max(1, countEnglishWords(clean)),
          endsSentence: /[.!?]["'”’)\]]*$/.test(clean),
        };
      })
      .filter((c) => Boolean(c.text));
  }

  const paragraphs = text
    .split(/\n\s*\n+|\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: SpeedReadingChunk[] = [];
  let chunkIdx = 0;

  paragraphs.forEach((paragraph, pIdx) => {
    const tokens = paragraph.split(/\s+/).filter(Boolean);
    let buffer: string[] = [];

    const flush = (endsSentence: boolean) => {
      if (buffer.length === 0) return;
      const chunkText = buffer.join(' ');
      chunks.push({
        index: chunkIdx++,
        paragraphIndex: pIdx,
        text: chunkText,
        wordCount: Math.max(1, countEnglishWords(chunkText)),
        endsSentence,
      });
      buffer = [];
    };

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      const normalized = token.replace(/^["'“(]+|[,.;:!?)"'”]+$/g, '').toLowerCase();

      // Start new chunk before preposition/conjunction if buffer already has >= 3 words
      if (buffer.length >= 3 && BOUNDARY_SPLIT_WORDS.has(normalized)) {
        flush(false);
      }

      buffer.push(token);

      const lowerForAbbrev = token.replace(/["'”’)\]]+$/g, '').toLowerCase();
      const hasSentenceStop =
        /[.!?]["'”’)\]]*$/.test(token) && !ABBREVIATIONS.has(lowerForAbbrev);
      const hasClausePunct = /[,;:—–]["'”’)\]]*$/.test(token);

      if (hasSentenceStop) {
        flush(true);
      } else if (hasClausePunct && buffer.length >= 2) {
        flush(false);
      } else if (buffer.length >= 5) {
        flush(false);
      }
    }

    flush(true);
  });

  return chunks;
}

/**
 * Segments passage into ~10-word lines per paragraph for Line Pacer mode.
 */
export function segmentIntoLines(
  text: string,
  wordsPerLine: number = 10
): SpeedReadingChunk[] {
  const paragraphs = text
    .split(/\n\s*\n+|\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const lines: SpeedReadingChunk[] = [];
  let idx = 0;

  paragraphs.forEach((paragraph, pIdx) => {
    const tokens = paragraph.split(/\s+/).filter(Boolean);
    for (let i = 0; i < tokens.length; i += wordsPerLine) {
      const slice = tokens.slice(i, i + wordsPerLine);
      const lineText = slice.join(' ');
      lines.push({
        index: idx++,
        paragraphIndex: pIdx,
        text: lineText,
        wordCount: Math.max(1, countEnglishWords(lineText)),
        endsSentence: /[.!?]["'”’)\]]*$/.test(lineText),
      });
    }
  });

  return lines;
}

/**
 * Calculates how many milliseconds a chunk should remain illuminated at a target WPM.
 * Adds a gentle micro-pause at sentence boundaries so comprehension remains natural.
 */
export function computeChunkDurationMs(
  wordCount: number,
  wpm: number,
  endsSentence: boolean = false
): number {
  const safeWpm = Math.max(60, Math.min(600, wpm));
  const safeWords = Math.max(1, wordCount);
  const baseMs = (safeWords / safeWpm) * 60_000;
  const pauseMs = endsSentence ? Math.min(240, baseMs * 0.15) : 0;
  return Math.max(180, Math.round(baseMs + pauseMs));
}

/**
 * Calculates WPM = (wordCount / readingSeconds) * 60 and detects > 600 WPM skimming flags.
 */
export function calculateWpm(
  wordCount: number,
  readingSeconds: number
): { wpm: number; isSuspicious: boolean } {
  if (wordCount <= 0 || readingSeconds <= 0) {
    return { wpm: 0, isSuspicious: false };
  }
  const wpm = Math.max(1, Math.round((wordCount / readingSeconds) * 60));
  return {
    wpm,
    isSuspicious: wpm > 600,
  };
}

/**
 * Evaluates Speed Reading fluency combining speed (WPM) and closed-book comprehension (%).
 */
export function evaluateReadingFluency(params: {
  wpm: number;
  targetWpm: number;
  comprehensionPct: number;
  isSuspicious?: boolean;
}): FluencyEvaluation {
  const { wpm, targetWpm, comprehensionPct, isSuspicious } = params;

  if (isSuspicious || wpm > 600) {
    return {
      zone: 'suspicious',
      title: 'Tốc độ bất thường (> 600 WPM)',
      feedback:
        'Hệ thống phát hiện thời gian đọc quá nhanh so với độ dài bài. Hãy đọc nghiêm túc từng ý để đo WPM thực chất nhé.',
      badgeClass: 'bg-fc-error-bg text-fc-error border-fc-error/30',
    };
  }

  if (comprehensionPct < 60) {
    return {
      zone: 'slow_down',
      title: 'Hiểu bài < 60% — Cần giảm nhẹ tốc độ',
      feedback: `Em đang đọc ở ${wpm} WPM nhưng độ hiểu mới đạt ${comprehensionPct}%. Hãy giảm khoảng 20–30 WPM ở bài tới để nắm chắc ý chính hơn.`,
      badgeClass: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    };
  }

  if (wpm >= targetWpm && comprehensionPct >= 70) {
    return {
      zone: 'green',
      title: 'Đạt chuẩn Vùng Xanh (Nhanh & Chắc ý)',
      feedback: `Xuất sắc! Em đạt ${wpm} WPM (vượt mục tiêu ${targetWpm} WPM) với ${comprehensionPct}% hiểu bài. Có thể nâng target thêm +20 WPM ở buổi sau.`,
      badgeClass: 'bg-fc-success-bg text-fc-success-ink border-fc-success/30',
    };
  }

  if (comprehensionPct >= 95 && wpm < targetWpm) {
    return {
      zone: 'speed_up',
      title: 'Hiểu rất chắc — Hãy đẩy tốc độ cao hơn!',
      feedback: `Em hiểu ${comprehensionPct}% rất vững nhưng tốc độ ${wpm} WPM vẫn dưới mốc ${targetWpm} WPM. Hãy dùng Guided Pacer để ép mắt lướt nhanh hơn nhé!`,
      badgeClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    };
  }

  return {
    zone: 'keep_practicing',
    title: 'Đang tiến bộ ổn định',
    feedback: `Tốc độ hiện tại ${wpm} WPM với ${comprehensionPct}% hiểu bài. Hãy giữ độ hiểu >= 70% và tăng dần nhịp mắt thêm +15 WPM mỗi lượt.`,
    badgeClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
  };
}

/**
 * Returns the ordered active stages for a Speed Reading task.
 */
export function getActiveSequence(
  enabledModes: SpeedReadingEnabledModes
): SpeedReadingModeId[] {
  const defaultOrder: SpeedReadingModeId[] = ['guided_pacer', 'timed_wpm', 'skim_scan'];
  const order =
    enabledModes.sequence_order && enabledModes.sequence_order.length > 0
      ? enabledModes.sequence_order
      : defaultOrder;

  const active = order.filter((m) => enabledModes[m]);
  // Append any enabled mode accidentally missing from sequence_order
  for (const fallback of defaultOrder) {
    if (enabledModes[fallback] && !active.includes(fallback)) {
      active.push(fallback);
    }
  }
  return active;
}

function makeLocalId(prefix: string, idx: number): string {
  return `${prefix}-${idx + 1}`;
}

/**
 * Parses either raw JSON or simple Markdown/Text template into a Speed Reading task draft.
 * Markdown/Text template format:
 *   Title: ...
 *   Topic: ...
 *   Level: B2
 *   Track: ielts
 *   === PASSAGE ===
 *   ...
 *   === QUIZ ===
 *   1. Question?
 *   A. ...
 *   B. ...
 *   C. ...
 *   D. ...
 *   Answer: B
 *   Explanation: ...
 *   === SCAN ===
 *   1. Prompt [20s] -> Sentence 3 | Explanation...
 *   (or -> "exact phrase in sentence")
 */
function isNaturalQuizHeading(clean: string): boolean {
  if (!clean || clean.length > 100) return false;
  if (clean.endsWith('?')) return false;
  if (/^[A-D][.)]\s+/i.test(clean)) return false;
  if (/^={2,}\s*(QUIZ|COMPREHENSION|CÂU HỎI|TRẮC NGHIỆM)\s*={2,}$/i.test(clean)) return true;
  if (/^#+\s*(QUIZ|COMPREHENSION|CÂU HỎI|TRẮC NGHIỆM)/i.test(clean)) return true;
  return /^(?:\d+\s+)?(?:câu hỏi(?:\s+(?:kiểm tra|hiểu bài|trắc nghiệm|ý chính|đọc hiểu))?|comprehension(?:\s+(?:check|questions?))?|multiple\s+choice(?:\s+questions?)?|quiz)\b/i.test(
    clean
  );
}

function isOptionLine(clean: string): boolean {
  return /^[A-D][.)]\s+.+$/i.test(clean);
}

/**
 * Nhận diện dòng tổng hợp đáp án dạng:
 * - "Đáp án nhanh cho GV: 1.B — 2.C — 3.A — 4.B — 5.C"
 * - "Đáp án: 1B, 2C, 3A"
 * - "Answer key: 1) B - 2) C"
 * - "1.B — 2.C — 3.A" (khi có >= 2 cặp)
 */
function parseAnswerKeySummaryLine(
  clean: string
): Map<number, 'A' | 'B' | 'C' | 'D'> | null {
  const headerMatch = clean.match(
    /^(?:đáp án(?:\s+nhanh)?(?:\s+cho\s+(?:gv|giáo viên))?|answer\s*key|answers?|key)\s*[:：\-—–]?\s*(.+)$/i
  );
  const body = headerMatch ? headerMatch[1].trim() : clean;
  if (!body) return null;

  // Tìm tất cả cặp số + chữ cái A-D
  const pairRegex = /(?:^|[\s,;|—–\-/])(?:Q|Câu)?\s*(\d{1,2})\s*[.):\-–—]?\s*([A-D])(?=$|[\s,;|—–\-/])/gi;
  const map = new Map<number, 'A' | 'B' | 'C' | 'D'>();
  let match: RegExpExecArray | null;
  while ((match = pairRegex.exec(body)) !== null) {
    const qNum = Number(match[1]);
    const letter = match[2].toUpperCase() as 'A' | 'B' | 'C' | 'D';
    if (qNum >= 1 && qNum <= 99) {
      map.set(qNum, letter);
    }
  }

  if (headerMatch && map.size >= 1) return map;
  if (!headerMatch && map.size >= 2) {
    // Đảm bảo dòng hầu như chỉ chứa các cặp đáp án (tránh nhầm câu văn bình thường)
    const stripped = body
      .replace(/(?:Q|Câu)?\s*\d{1,2}\s*[.):\-–—]?\s*[A-D]/gi, '')
      .replace(/[\s,;|—–\-/.()]/g, '');
    if (stripped.length === 0) return map;
  }
  return null;
}

function findImplicitQuizStartIndex(lines: string[]): number {
  for (let i = 0; i < lines.length; i++) {
    const clean = lines[i].trim();
    if (!clean || isOptionLine(clean)) continue;
    // Tìm 2 dòng không rỗng tiếp theo xem có bắt đầu bằng A. và B. hay không
    const nextNonEmpty: string[] = [];
    for (let j = i + 1; j < lines.length && nextNonEmpty.length < 3; j++) {
      const nc = lines[j].trim();
      if (nc) nextNonEmpty.push(nc);
    }
    if (
      nextNonEmpty.length >= 2 &&
      /^A[.)]\s+.+$/i.test(nextNonEmpty[0]) &&
      /^B[.)]\s+.+$/i.test(nextNonEmpty[1])
    ) {
      return i;
    }
  }
  return -1;
}

export function parseSpeedReadingQuickImport(rawInput: string): ParsedSpeedReadingDraft {
  const trimmed = rawInput.trim();
  const warnings: string[] = [];

  if (!trimmed) {
    return {
      title: '',
      topic: '',
      cefr_level: 'B1',
      track: 'general',
      passage_text: '',
      word_count: 0,
      comprehension_questions: [],
      scan_items: [],
      warnings: ['Nội dung trống. Vui lòng dán Text/Markdown hoặc JSON.'],
      hasExplicitTitle: false,
      hasExplicitTopic: false,
      hasExplicitCefr: false,
      hasExplicitTrack: false,
      answerKeyAppliedCount: 0,
    };
  }

  // Try JSON first if starts with {
  if (trimmed.startsWith('{')) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      const passage = String(obj.passage_text ?? obj.passage ?? '').trim();
      const sentences = splitIntoSentences(passage);
      const rawQuiz = Array.isArray(obj.comprehension_questions ?? obj.quiz)
        ? ((obj.comprehension_questions ?? obj.quiz) as Array<Record<string, unknown>>)
        : [];
      const quiz: SpeedReadingComprehensionQuestion[] = rawQuiz.map((q, idx) => {
        const opts = (q.options ?? {}) as Record<string, unknown>;
        const ans = String(q.correct_option ?? q.answer ?? 'A').trim().toUpperCase();
        const validAns: 'A' | 'B' | 'C' | 'D' =
          ans === 'B' || ans === 'C' || ans === 'D' ? ans : 'A';
        return {
          id: String(q.id ?? makeLocalId('q', idx)),
          question: String(q.question ?? '').trim(),
          options: {
            A: String(opts.A ?? opts.a ?? '').trim(),
            B: String(opts.B ?? opts.b ?? '').trim(),
            C: String(opts.C ?? opts.c ?? '').trim(),
            D: String(opts.D ?? opts.d ?? '').trim(),
          },
          correct_option: validAns,
          explanation: q.explanation ? String(q.explanation).trim() : undefined,
        };
      });

      const rawScan = Array.isArray(obj.scan_items ?? obj.scan)
        ? ((obj.scan_items ?? obj.scan) as Array<Record<string, unknown>>)
        : [];
      const scan: SpeedReadingScanItem[] = rawScan.map((s, idx) => {
        let targetIdx = Number(s.target_sentence_index ?? 0);
        if (Number.isNaN(targetIdx) || targetIdx < 0) targetIdx = 0;
        if (sentences.length > 0 && targetIdx >= sentences.length) {
          targetIdx = sentences.length - 1;
        }
        return {
          id: String(s.id ?? makeLocalId('scan', idx)),
          prompt: String(s.prompt ?? '').trim(),
          target_sentence_index: targetIdx,
          time_limit_seconds: Math.max(5, Number(s.time_limit_seconds ?? 20) || 20),
          explanation: s.explanation ? String(s.explanation).trim() : undefined,
        };
      });

      const rawLevel = obj.cefr_level ?? obj.level;
      const levelRaw = String(rawLevel ?? 'B1').toUpperCase();
      const hasLevel = Boolean(rawLevel) && ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(levelRaw);
      const cefr: CefrLevel = (hasLevel ? levelRaw : 'B1') as CefrLevel;

      const rawTrack = obj.track;
      const trackRaw = String(rawTrack ?? 'general').toLowerCase();
      const hasTrack =
        Boolean(rawTrack) &&
        ['ielts', 'thptqg', 'toeic', 'communication', 'general'].includes(trackRaw);
      const track: SpeedReadingTrack = (hasTrack ? trackRaw : 'general') as SpeedReadingTrack;

      const hasTitle = Boolean(String(obj.title ?? '').trim());
      const hasTopic = Boolean(String(obj.topic ?? '').trim());

      return {
        title: String(obj.title ?? '').trim(),
        topic: String(obj.topic ?? '').trim(),
        cefr_level: cefr,
        track,
        passage_text: passage,
        word_count: countEnglishWords(passage),
        comprehension_questions: quiz,
        scan_items: scan,
        warnings,
        hasExplicitTitle: hasTitle,
        hasExplicitTopic: hasTopic,
        hasExplicitCefr: hasLevel,
        hasExplicitTrack: hasTrack,
        answerKeyAppliedCount: quiz.length,
      };
    } catch {
      warnings.push('Không parse được JSON hợp lệ — đã chuyển sang phân tích dạng Text/Markdown.');
    }
  }

  // Markdown / Structured / Natural Text parser
  let title = '';
  let topic = '';
  let cefr: CefrLevel = 'B1';
  let track: SpeedReadingTrack = 'general';
  let hasExplicitTitle = false;
  let hasExplicitTopic = false;
  let hasExplicitCefr = false;
  let hasExplicitTrack = false;

  const lines = trimmed.split(/\r?\n/);
  const sectionLines: Record<'header' | 'passage' | 'quiz' | 'scan', string[]> = {
    header: [],
    passage: [],
    quiz: [],
    scan: [],
  };

  let currentSection: 'header' | 'passage' | 'quiz' | 'scan' = 'header';
  const summaryAnswerKey = new Map<number, 'A' | 'B' | 'C' | 'D'>();

  for (const line of lines) {
    const clean = line.trim();
    if (/^={2,}\s*(PASSAGE|ĐOẠN VĂN|TEXT)\s*={2,}$/i.test(clean) || /^#+\s*(PASSAGE|ĐOẠN VĂN)/i.test(clean)) {
      currentSection = 'passage';
      continue;
    }
    if (isNaturalQuizHeading(clean)) {
      currentSection = 'quiz';
      continue;
    }
    if (/^={2,}\s*(SCAN|SKIM\s*\/?\s*SCAN)\s*={2,}$/i.test(clean) || /^#+\s*(SCAN|SKIM)/i.test(clean)) {
      currentSection = 'scan';
      continue;
    }

    if (currentSection === 'header') {
      const mTitle = clean.match(/^(?:Title|Tiêu đề)\s*:\s*(.+)$/i);
      if (mTitle) {
        title = mTitle[1].trim();
        hasExplicitTitle = Boolean(title);
        continue;
      }
      const mTopic = clean.match(/^(?:Topic|Chủ đề)\s*:\s*(.+)$/i);
      if (mTopic) {
        topic = mTopic[1].trim();
        hasExplicitTopic = Boolean(topic);
        continue;
      }
      const mLevel = clean.match(/^(?:Level|CEFR)\s*:\s*(A1|A2|B1|B2|C1|C2)/i);
      if (mLevel) {
        cefr = mLevel[1].toUpperCase() as CefrLevel;
        hasExplicitCefr = true;
        continue;
      }
      const mTrack = clean.match(/^(?:Track|Mục tiêu)\s*:\s*(ielts|thptqg|toeic|communication|general)/i);
      if (mTrack) {
        track = mTrack[1].toLowerCase() as SpeedReadingTrack;
        hasExplicitTrack = true;
        continue;
      }
      // Giữ cả dòng trống khi có đoạn văn tự nhiên để tách tiêu đề / đoạn văn chính xác
      if (clean || sectionLines.passage.length > 0) {
        sectionLines.passage.push(line);
      }
    } else {
      sectionLines[currentSection].push(line);
    }
  }

  // Fallback: nếu không có tiêu đề === QUIZ === / "Câu hỏi", tự tách phần câu hỏi bắt đầu bằng câu + A. + B.
  if (sectionLines.quiz.length === 0 && sectionLines.passage.length > 0) {
    const implicitQuizIdx = findImplicitQuizStartIndex(sectionLines.passage);
    if (implicitQuizIdx >= 0) {
      sectionLines.quiz = sectionLines.passage.slice(implicitQuizIdx);
      sectionLines.passage = sectionLines.passage.slice(0, implicitQuizIdx);
    }
  }

  // Tự nhận diện dòng đầu ngắn gọn là Tiêu đề nếu chưa có Title:/Tiêu đề:
  let passageBlocks = sectionLines.passage
    .join('\n')
    .trim()
    .split(/\n\s*\n+/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (!hasExplicitTitle && passageBlocks.length >= 2) {
    const firstBlock = passageBlocks[0];
    const isSingleShortLine = !firstBlock.includes('\n') && firstBlock.length <= 90;
    const looksLikeHeading =
      isSingleShortLine &&
      !/[.!?]$/.test(firstBlock) &&
      firstBlock.split(/\s+/).filter(Boolean).length >= 2 &&
      !isOptionLine(firstBlock);
    if (looksLikeHeading) {
      title = firstBlock.replace(/^#+\s*/, '').trim();
      hasExplicitTitle = Boolean(title);
      passageBlocks = passageBlocks.slice(1);
    }
  }

  const passageText = passageBlocks.join('\n\n').trim();
  const sentences = splitIntoSentences(passageText);

  // Parse Quiz blocks
  const quizItems: SpeedReadingComprehensionQuestion[] = [];
  let activeQ: {
    question: string;
    options: Record<'A' | 'B' | 'C' | 'D', string>;
    correct_option: 'A' | 'B' | 'C' | 'D';
    hasExplicitAnswer: boolean;
    explanation?: string;
  } | null = null;

  const flushQ = () => {
    if (activeQ && activeQ.question) {
      quizItems.push({
        id: makeLocalId('q', quizItems.length),
        question: activeQ.question,
        options: activeQ.options,
        correct_option: activeQ.correct_option,
        explanation: activeQ.explanation,
      });
    }
    activeQ = null;
  };

  for (const rawLine of sectionLines.quiz) {
    const line = rawLine.trim();
    if (!line) continue;

    // Ưu tiên kiểm tra dòng tổng hợp đáp án: "Đáp án nhanh cho GV: 1.B — 2.C — 3.A — 4.B — 5.C"
    const keyMap = parseAnswerKeySummaryLine(line);
    if (keyMap && (keyMap.size >= 2 || (activeQ === null && keyMap.size >= 1))) {
      flushQ();
      for (const [qNum, letter] of keyMap.entries()) {
        summaryAnswerKey.set(qNum, letter);
      }
      continue;
    }

    const optMatch = line.match(/^([A-D])[.)]\s*(.+)$/i);
    if (optMatch && activeQ) {
      const key = optMatch[1].toUpperCase() as 'A' | 'B' | 'C' | 'D';
      activeQ.options[key] = optMatch[2].trim();
      continue;
    }

    const ansMatch = line.match(/^(?:Answer|Ans|Đáp án)\s*[:：\-]?\s*([A-D])\b/i);
    if (ansMatch && activeQ) {
      activeQ.correct_option = ansMatch[1].toUpperCase() as 'A' | 'B' | 'C' | 'D';
      activeQ.hasExplicitAnswer = true;
      continue;
    }

    const expMatch = line.match(/^(?:Explanation|Explain|Giải thích)\s*:\s*(.+)$/i);
    if (expMatch && activeQ) {
      activeQ.explanation = expMatch[1].trim();
      continue;
    }

    // Dòng câu hỏi mới (có thể có hoặc không có số thứ tự)
    const qLine = line.replace(/^(?:Q?\d+[.)]\s*|Question\s*\d+\s*:\s*|Câu\s*\d+\s*[:.)]\s*)/i, '').trim();
    if (qLine) {
      flushQ();
      activeQ = {
        question: qLine,
        options: { A: '', B: '', C: '', D: '' },
        correct_option: 'A',
        hasExplicitAnswer: false,
      };
    }
  }
  flushQ();

  // Áp dụng dòng đáp án tổng hợp (1-based) vào danh sách câu hỏi
  let answerKeyAppliedCount = 0;
  for (const [qNum, letter] of summaryAnswerKey.entries()) {
    const target = quizItems[qNum - 1];
    if (target) {
      target.correct_option = letter;
      answerKeyAppliedCount += 1;
    } else {
      warnings.push(`Đáp án câu ${qNum} (${letter}) không khớp với ${quizItems.length} câu hỏi nhận diện được.`);
    }
  }

  // Kiểm tra dòng đáp án tổng hợp lỡ rơi vào cuối phần scan (nếu có)
  const scanSourceLines: string[] = [];
  for (const rawLine of sectionLines.scan) {
    const clean = rawLine.trim();
    const keyMap = clean ? parseAnswerKeySummaryLine(clean) : null;
    if (keyMap && keyMap.size >= 2) {
      for (const [qNum, letter] of keyMap.entries()) {
        const target = quizItems[qNum - 1];
        if (target) {
          target.correct_option = letter;
          answerKeyAppliedCount += 1;
        }
      }
    } else {
      scanSourceLines.push(rawLine);
    }
  }

  // Parse Scan items
  const scanItems: SpeedReadingScanItem[] = [];
  for (const rawLine of scanSourceLines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Strip leading numbering "1. "
    const body = line.replace(/^\d+[.)]\s*/, '').trim();
    const parts = body.split('->');
    const left = (parts[0] ?? '').trim();
    const right = (parts.slice(1).join('->') ?? '').trim();

    let timeLimit = 20;
    const timeMatch = left.match(/\[(\d+)\s*s\]/i);
    if (timeMatch) {
      timeLimit = Math.max(5, Number(timeMatch[1]) || 20);
    }
    const prompt = left.replace(/\[\d+\s*s\]/gi, '').trim();

    let targetIdx = 0;
    let explanation: string | undefined;
    if (right) {
      const rightParts = right.split('|');
      const refPart = (rightParts[0] ?? '').trim();
      if (rightParts.length > 1) {
        explanation = rightParts.slice(1).join('|').trim() || undefined;
      }

      const numMatch = refPart.match(/(?:Sentence|Câu|S)\s*#?\s*(\d+)/i);
      if (numMatch) {
        // 1-based human numbering -> 0-based index
        targetIdx = Math.max(0, Number(numMatch[1]) - 1);
      } else {
        const quoteClean = refPart.replace(/^["'“]|["'”]$/g, '').toLowerCase();
        const foundIdx = sentences.findIndex((s) =>
          s.text.toLowerCase().includes(quoteClean)
        );
        if (foundIdx >= 0) {
          targetIdx = foundIdx;
        } else if (sentences.length > 0) {
          warnings.push(`Không khớp tự động câu chứa "${refPart}" cho mục Scan "${prompt}" — tạm gán Câu 1.`);
        }
      }
    }

    if (sentences.length > 0 && targetIdx >= sentences.length) {
      targetIdx = sentences.length - 1;
    }

    if (prompt) {
      scanItems.push({
        id: makeLocalId('scan', scanItems.length),
        prompt,
        target_sentence_index: targetIdx,
        time_limit_seconds: timeLimit,
        explanation,
      });
    }
  }

  if (!passageText && quizItems.length === 0 && scanItems.length === 0) {
    warnings.push('Chưa nhận diện được đoạn văn hoặc câu hỏi. Hãy kiểm tra lại định dạng dán.');
  }

  return {
    title,
    topic,
    cefr_level: cefr,
    track,
    passage_text: passageText,
    word_count: countEnglishWords(passageText),
    comprehension_questions: quizItems,
    scan_items: scanItems,
    warnings,
    hasExplicitTitle,
    hasExplicitTopic,
    hasExplicitCefr,
    hasExplicitTrack,
    answerKeyAppliedCount,
  };
}

/**
 * Mốc tốc độ đọc gợi ý (WPM) theo trình độ CEFR cho Máy dẫn nhịp mắt (Guided Pacer)
 * khi chưa biết tốc độ thực tế của học sinh.
 */
export const CEFR_PACER_BENCHMARKS: Record<
  CefrLevel,
  { initial_wpm: number; target_wpm: number }
> = {
  A1: { initial_wpm: 90, target_wpm: 130 },
  A2: { initial_wpm: 110, target_wpm: 160 },
  B1: { initial_wpm: 140, target_wpm: 200 },
  B2: { initial_wpm: 170, target_wpm: 240 },
  C1: { initial_wpm: 200, target_wpm: 280 },
  C2: { initial_wpm: 230, target_wpm: 320 },
};

export interface SuggestedWpmResult {
  initialWpm: number;
  targetWpm: number;
  source: 'student_history' | 'cefr_benchmark';
  sampleCount: number;
  speedReadingCount: number;
  extensiveReadingCount: number;
}

export function roundWpmToStep(raw: number, min = 80, max = 400): number {
  if (!Number.isFinite(raw) || raw <= 0) return min;
  const rounded = Math.round(raw / 10) * 10;
  return Math.max(min, Math.min(max, rounded));
}

/**
 * Gợi ý tốc độ Pacer (Initial & Target WPM) từ lịch sử Đọc nhanh (Speed Lab)
 * và Đọc mở rộng (reading_wpm). Lọc nhiễu ngoài [40, 500] WPM.
 * Nếu chưa có dữ liệu hợp lệ thì dùng mốc mặc định theo CEFR.
 */
export function computeSuggestedWpmFromSamples(params: {
  speedReadingWpms?: readonly number[];
  extensiveReadingWpms?: readonly number[];
  cefrLevel: CefrLevel;
}): SuggestedWpmResult {
  const validSpeed = (params.speedReadingWpms ?? []).filter(
    (v) => Number.isFinite(v) && v >= 40 && v <= 500
  );
  const validReading = (params.extensiveReadingWpms ?? []).filter(
    (v) => Number.isFinite(v) && v >= 40 && v <= 500
  );
  const combined = [...validSpeed, ...validReading];
  const bench = CEFR_PACER_BENCHMARKS[params.cefrLevel] ?? CEFR_PACER_BENCHMARKS.B1;

  if (combined.length === 0) {
    return {
      initialWpm: bench.initial_wpm,
      targetWpm: bench.target_wpm,
      source: 'cefr_benchmark',
      sampleCount: 0,
      speedReadingCount: 0,
      extensiveReadingCount: 0,
    };
  }

  const avg = combined.reduce((sum, v) => sum + v, 0) / combined.length;
  const initialWpm = roundWpmToStep(avg, 80, 400);
  const targetWpm = Math.min(
    450,
    Math.max(initialWpm + 40, roundWpmToStep(initialWpm * 1.3, 100, 450))
  );

  return {
    initialWpm,
    targetWpm,
    source: 'student_history',
    sampleCount: combined.length,
    speedReadingCount: validSpeed.length,
    extensiveReadingCount: validReading.length,
  };
}

/**
 * Xác định tốc độ khởi đầu cho từng học sinh khi mở Chế độ A (Guided Pacer).
 * Chỉ tự cá nhân hóa khi pacer_mode === 'auto'; bài cũ (undefined) hoặc 'manual' giữ nguyên initial_wpm cố định.
 */
export function resolveStudentPacerStartWpm(params: {
  pacerConfig?: Partial<SpeedReadingPacerConfig> | null;
  cefrLevel: CefrLevel;
  speedReadingWpms?: readonly number[];
  extensiveReadingWpms?: readonly number[];
}): SuggestedWpmResult {
  const cfg = params.pacerConfig;
  const bench = CEFR_PACER_BENCHMARKS[params.cefrLevel] ?? CEFR_PACER_BENCHMARKS.B1;

  if (cfg?.pacer_mode === 'auto') {
    return computeSuggestedWpmFromSamples({
      speedReadingWpms: params.speedReadingWpms,
      extensiveReadingWpms: params.extensiveReadingWpms,
      cefrLevel: params.cefrLevel,
    });
  }

  const manualInitial =
    typeof cfg?.initial_wpm === 'number' && cfg.initial_wpm > 0
      ? roundWpmToStep(cfg.initial_wpm, 80, 400)
      : bench.initial_wpm;
  const manualTarget =
    typeof cfg?.target_wpm === 'number' && cfg.target_wpm > 0
      ? roundWpmToStep(cfg.target_wpm, 100, 450)
      : bench.target_wpm;

  return {
    initialWpm: manualInitial,
    targetWpm: Math.max(manualInitial, manualTarget),
    source: 'cefr_benchmark',
    sampleCount: 0,
    speedReadingCount: 0,
    extensiveReadingCount: 0,
  };
}
