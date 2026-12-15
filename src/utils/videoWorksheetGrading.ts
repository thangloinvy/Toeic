import type {
  VideoWorksheetAnswerKeyEntry,
  VideoWorksheetAnswerKeyMap,
  VideoWorksheetGradeMap,
  VideoWorksheetGradeStatus,
  VideoWorksheetQuestionGrade,
  VideoWorksheetQuestionKind,
} from '../types/videoWorksheet';

const CHOICE_LETTER_RE =
  /^(?:\(([a-f])\)(?:\s|$)|\[([a-f])\](?:\s|$)|([a-f])(?:\.|[):]|\s*[-–—])(?:\s|$))/i;
const BARE_CHOICE_RE = /^[a-f]$/i;

export function normalizeVideoMcqToken(raw: string | null | undefined): string {
  const collapsed = String(raw ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!collapsed) return '';
  const trimmed = collapsed.replace(/[.,;:!?]+$/, '').trim();
  switch (trimmed) {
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
      return trimmed;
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

/**
 * Matches a student's video worksheet answer against an MCQ key.
 * Mirrors PostgreSQL `video_worksheet_internal.match_mcq_answer`.
 */
export function matchVideoMcqAnswer(
  studentAnswer: string | null | undefined,
  correctAnswer: string | null | undefined
): boolean {
  const stuRaw = String(studentAnswer ?? '').trim();
  const keyRaw = String(correctAnswer ?? '').trim();
  if (!stuRaw || !keyRaw) return false;

  const normStu = normalizeVideoMcqToken(stuRaw);
  const stuLetter = extractVideoMcqChoiceLetter(stuRaw);

  for (const part of keyRaw.split('|')) {
    const normKey = normalizeVideoMcqToken(part);
    if (!normKey) continue;
    if (normStu === normKey) return true;
    if (BARE_CHOICE_RE.test(normKey) && stuLetter === normKey) return true;
    const keyLetter = extractVideoMcqChoiceLetter(part);
    if (keyLetter && BARE_CHOICE_RE.test(normStu) && keyLetter === normStu) return true;
  }
  return false;
}

const MCQ_HINT_TOKENS = new Set(['true', 'false', 'yes', 'no', 'not given', 't', 'f', 'y', 'n', 'ng']);

function classifyParsedKeyToken(rawAnswer: string, forcedKind?: VideoWorksheetQuestionKind): VideoWorksheetAnswerKeyEntry {
  const clean = rawAnswer.trim();
  if (forcedKind) {
    return { kind: forcedKind, correct_answer: clean };
  }
  const tokens = clean
    .split('|')
    .map((part) => normalizeVideoMcqToken(part))
    .filter(Boolean);
  const looksMcq =
    tokens.length > 0 &&
    tokens.every((token) => BARE_CHOICE_RE.test(token) || MCQ_HINT_TOKENS.has(token) || /^[a-f](?:\s*[-–—.):]\s*.+)$/i.test(clean));
  return {
    kind: looksMcq ? 'mcq' : 'open',
    correct_answer: clean,
  };
}

function parseExplicitTag(rawBody: string): { kind?: VideoWorksheetQuestionKind; text: string } {
  const trimmed = rawBody.trim();
  const tagMatch = /^\[(?:(tự\s*luận|tu\s*luan|open|essay)|(trắc\s*nghiệm|trac\s*nghiem|mcq))\]\s*(.*)$/i.exec(trimmed);
  if (!tagMatch) return { text: trimmed };
  if (tagMatch[1]) return { kind: 'open', text: tagMatch[3].trim() };
  return { kind: 'mcq', text: tagMatch[3].trim() };
}

/**
 * Parses bulk teacher input such as:
 * - "1. A" / "2) True" / "3. [Tự luận] Because..."
 * - Inline "1. A 2. B 3. C"
 * - Sequential lines when there are N unnumbered non-empty lines matching questionCount
 */
export function parseBulkVideoAnswerKeys(
  rawText: string,
  questionCount: number
): VideoWorksheetAnswerKeyMap {
  const result: VideoWorksheetAnswerKeyMap = {};
  if (!rawText.trim() || questionCount <= 0) return result;

  const lines = rawText
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  // Check inline multi-pair line format (e.g. "1. A  2. B  3. C")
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
    return result;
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
    const entry = classifyParsedKeyToken(text, kind);
    if (entry.kind === 'mcq' && /^[a-f]$/i.test(entry.correct_answer)) {
      entry.correct_answer = entry.correct_answer.toUpperCase();
    }
    result[String(idx)] = entry;
  }

  if (parsedNumbered) return result;

  // Sequential lines mapped 0..min(lines.length, questionCount)-1
  lines.slice(0, questionCount).forEach((line, idx) => {
    const { kind, text } = parseExplicitTag(line);
    if (!text && kind === 'mcq') return;
    const entry = classifyParsedKeyToken(text, kind);
    if (entry.kind === 'mcq' && /^[a-f]$/i.test(entry.correct_answer)) {
      entry.correct_answer = entry.correct_answer.toUpperCase();
    }
    result[String(idx)] = entry;
  });

  return result;
}

export function countAnswerKeyStats(keys: VideoWorksheetAnswerKeyMap): {
  total: number;
  mcqCount: number;
  openCount: number;
} {
  let mcqCount = 0;
  let openCount = 0;
  for (const entry of Object.values(keys)) {
    if (entry.kind === 'mcq') mcqCount += 1;
    else openCount += 1;
  }
  return { total: mcqCount + openCount, mcqCount, openCount };
}

export interface ComputedQuestionGrade {
  index: number;
  hidden: boolean;
  kind: VideoWorksheetQuestionKind;
  correctAnswer: string;
  status: VideoWorksheetGradeStatus;
  source: 'auto' | 'teacher';
  note?: string;
}

export interface SubmissionGradingSummary {
  items: ComputedQuestionGrade[];
  mcqTotal: number;
  mcqCorrect: number;
  mcqIncorrect: number;
  openTotal: number;
  openGraded: number;
  openPending: number;
  canConfirm: boolean;
  confirmedAt: string | null;
}

/**
 * Computes effective per-question grading summary for a video worksheet submission:
 * - Visible MCQ questions with a key are auto-graded immediately (unless overridden by teacher).
 * - Open-ended questions are NEVER auto-graded even when a reference answer exists;
 *   they stay 'pending' until explicitly graded by a teacher.
 */
export function computeSubmissionGradingSummary(params: {
  questionCount: number;
  answers: readonly string[];
  hiddenIndexes?: readonly number[];
  answerKeys: VideoWorksheetAnswerKeyMap;
  savedGrades?: VideoWorksheetGradeMap;
  confirmedAt?: string | null;
}): SubmissionGradingSummary {
  const hiddenSet = new Set(params.hiddenIndexes ?? []);
  const items: ComputedQuestionGrade[] = [];
  let mcqTotal = 0;
  let mcqCorrect = 0;
  let mcqIncorrect = 0;
  let openTotal = 0;
  let openGraded = 0;
  let openPending = 0;

  for (let i = 0; i < params.questionCount; i++) {
    const keyStr = String(i);
    const hidden = hiddenSet.has(i);
    const keyEntry = params.answerKeys[keyStr];
    const saved = params.savedGrades?.[keyStr];
    const kind: VideoWorksheetQuestionKind = keyEntry?.kind === 'mcq' && keyEntry.correct_answer.trim() ? 'mcq' : 'open';
    const correctAnswer = keyEntry?.correct_answer?.trim() ?? '';
    const note = saved?.note?.trim() || undefined;

    if (hidden) {
      items.push({
        index: i,
        hidden: true,
        kind,
        correctAnswer,
        status: 'pending',
        source: 'teacher',
        note,
      });
      continue;
    }

    if (kind === 'mcq') {
      mcqTotal += 1;
      const teacherOverride =
        saved && saved.source === 'teacher' && saved.status !== 'pending';
      const status: VideoWorksheetGradeStatus = teacherOverride
        ? saved.status
        : matchVideoMcqAnswer(params.answers[i], correctAnswer)
          ? 'correct'
          : 'incorrect';
      const source: 'auto' | 'teacher' = teacherOverride ? 'teacher' : 'auto';
      if (status === 'correct') mcqCorrect += 1;
      else if (status === 'incorrect') mcqIncorrect += 1;
      items.push({
        index: i,
        hidden: false,
        kind: 'mcq',
        correctAnswer,
        status,
        source,
        note,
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
      items.push({
        index: i,
        hidden: false,
        kind: 'open',
        correctAnswer,
        status,
        source: 'teacher',
        note,
      });
    }
  }

  return {
    items,
    mcqTotal,
    mcqCorrect,
    mcqIncorrect,
    openTotal,
    openGraded,
    openPending,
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
    out[String(item.index)] = entry;
  }
  return out;
}
