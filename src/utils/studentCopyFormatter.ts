import type { AssignmentType } from '../types';

export interface CleanedStudentTitle {
  title: string;
  sourceTag: string | null;
}

export type StudentAssignmentIconName = 'zap' | 'target' | 'trophy' | 'file-text';

export const STUDENT_ASSIGNMENT_TYPE_META: Record<
  AssignmentType,
  {
    iconName: StudentAssignmentIconName;
    label: string;
    fullLabel: string;
    badgeClass: string;
  }
> = {
  weakness_drill: {
    iconName: 'zap',
    label: 'Luyện trúng đích',
    fullLabel: 'Luyện trúng đích',
    badgeClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border/80',
  },
  mini_test: {
    iconName: 'target',
    label: 'Kiểm tra ngắn',
    fullLabel: 'Kiểm tra ngắn',
    badgeClass: 'bg-fc-pending-bg text-fc-pending border-fc-pending/80',
  },
  full_test: {
    iconName: 'trophy',
    label: 'Đề thi chuẩn',
    fullLabel: 'Đề thi chuẩn',
    badgeClass: 'bg-fc-error-bg text-fc-error border-fc-error/80',
  },
  micro_homework: {
    iconName: 'file-text',
    label: 'Luyện tập nhanh',
    fullLabel: 'Luyện tập nhanh',
    badgeClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border/80',
  },
};

const CODE_PREFIX_REGEX =
  /^(?:\[\s*[A-Za-z]{1,4}\d+(?:[-_][A-Za-z0-9]+)*\s*\]\s*(?:[·|:/]|[-–—]+)?\s*|[A-Za-z]{1,4}\d+(?:[-_][A-Za-z0-9]+)+\s*(?:[·|:/]|[-–—]+)\s*)/;

const BARE_CODE_REGEX = /^[A-Za-z]{1,4}\d+(?:[-_][A-Za-z0-9]+)+$/;

function inferFriendlySkillFromText(raw: string): string | null {
  const s = raw.toLowerCase();
  if (/part\s*7|p7/.test(s)) return 'Luyện đọc Part 7';
  if (/part\s*6|p6/.test(s)) return 'Luyện điền từ Part 6';
  if (/part\s*5|p5/.test(s)) return 'Luyện ngữ pháp Part 5';
  if (/part\s*1|p1/.test(s)) return 'Luyện nghe tranh Part 1';
  if (/part\s*2|p2/.test(s)) return 'Luyện nghe hỏi–đáp Part 2';
  if (/part\s*3|p3/.test(s)) return 'Luyện nghe hội thoại Part 3';
  if (/part\s*4|p4/.test(s)) return 'Luyện nghe bài nói Part 4';
  if (/exit|mini.?test/.test(s)) return 'Mini-Test kiểm tra';
  return null;
}

/**
 * Cleans internal teacher management codes from assignment/task titles
 * before displaying them in the Student Portal.
 */
export function cleanStudentTaskTitle(
  rawTitle: string,
  rawCode?: string | null
): CleanedStudentTitle {
  let working = String(rawTitle ?? '').trim();
  const codeTrimmed = String(rawCode ?? '').trim();

  // Strip exact matching code prefix if present
  if (codeTrimmed) {
    const escapedCode = codeTrimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const exactPrefixRe = new RegExp(
      `^(?:\\[\\s*)?${escapedCode}(?:\\s*\\])?\\s*(?:[·|:/]|[-–—]+)?\\s*`,
      'i'
    );
    working = working.replace(exactPrefixRe, '').trim();
  }

  // Strip general internal code prefix like "B2-05-MiniTest-Exit · "
  working = working.replace(CODE_PREFIX_REGEX, '').trim();

  // Handle bare internal code strings like "B1-04-Part7-Micro"
  if (!working || BARE_CODE_REGEX.test(working)) {
    const sourceForParse = working || codeTrimmed || String(rawTitle ?? '');
    const sesMatch = sourceForParse.match(/\bB(\d{1,2})\b/i);
    const seqMatch = sourceForParse.match(/\bB\d{1,2}[-_](\d{1,2})\b/i);
    const skillName = inferFriendlySkillFromText(sourceForParse) ?? 'Bài luyện tập trọng tâm';
    const sessionSuffix = sesMatch
      ? ` · Buổi ${Number(sesMatch[1])}${seqMatch ? ` (#${seqMatch[1]})` : ''}`
      : '';
    return {
      title: `${skillName}${sessionSuffix}`,
      sourceTag: /ets\s*20\d{2}/i.test(sourceForParse)
        ? sourceForParse.match(/ets\s*20\d{2}(?:\s*t\d+)?/i)?.[0] ?? null
        : null,
    };
  }

  // Extract trailing source/question-count parens like "(ETS 2022 T1 – 10 câu)"
  let sourceTag: string | null = null;
  working = working
    .replace(/\(\s*([^()]*)\s*\)\s*$/g, (fullMatch, inner: string) => {
      const hasQuestionCount = /\d+\s*câu\b/i.test(inner);
      const etsMatch = inner.match(
        /(?:ETS\s*20\d{2}(?:\s*[-–—]?\s*(?:Test|T)\s*\d+)?|IELTS\s*\d+|Đề\s*minh\s*họa)/i
      );
      if (etsMatch) {
        sourceTag = etsMatch[0].replace(/\s+/g, ' ').trim();
      }
      if (hasQuestionCount || etsMatch) {
        return '';
      }
      return fullMatch;
    })
    .replace(/\s*[·\-–—]\s*\d+\s*câu\s*$/i, '')
    .trim();

  // Remove redundant leading/trailing separators
  working = working.replace(/^[·\-–—:\s]+|[·\-–—:\s]+$/g, '').trim();

  return {
    title: working || rawTitle.trim(),
    sourceTag,
  };
}

export interface PedagogicalTaskOrder {
  sessionNum: number;
  seqNum: number;
  isExitTest: boolean;
}

/**
 * Extracts session number (e.g. Buổi 2), activity index (03, 05), and whether
 * the task is an Exit/MiniTest so drills always come BEFORE exit checks in the same session.
 */
export function parsePedagogicalTaskOrder(
  title: string,
  code?: string | null,
  assignmentType?: string | null
): PedagogicalTaskOrder {
  const combined = `${code ?? ''} ${title ?? ''}`;

  // Session number: B2-03, B2P5, Buổi 2
  let sessionNum = 999;
  const codeSes = combined.match(/\bB(\d{1,2})(?:[-_](\d{1,2}))?/i);
  const viSes = combined.match(/buổi\s*(\d{1,2})/i);
  if (codeSes) {
    sessionNum = Number(codeSes[1]);
  } else if (viSes) {
    sessionNum = Number(viSes[1]);
  }

  let seqNum = 999;
  if (codeSes && codeSes[2]) {
    seqNum = Number(codeSes[2]);
  } else {
    const altSeq = combined.match(/#0*(\d{1,2})\b/);
    if (altSeq) seqNum = Number(altSeq[1]);
  }

  const isExitTest =
    assignmentType === 'mini_test' ||
    assignmentType === 'full_test' ||
    /exit|mini.?test|chốt buổi|kiểm tra tổng/i.test(combined);

  return { sessionNum, seqNum, isExitTest };
}

/**
 * Detects generic boilerplate summaries when real written teacher comments
 * should be surfaced from reading_submissions instead.
 */
export function isGenericFeedbackPlaceholder(text?: string | null): boolean {
  const s = String(text ?? '').trim().toLowerCase();
  if (!s) return true;
  return (
    s.startsWith('thầy/cô đã gửi nhận xét chi tiết') ||
    s.startsWith('thầy/cô đã chấm và nhận xét') ||
    s.startsWith('thầy/cô đã chấm & nhận xét') ||
    s.startsWith('thầy/cô đã hoàn tất chấm') ||
    s === 'đã chấm & nhận xét' ||
    s === 'đã duyệt bài'
  );
}

/**
 * Rewrites teacher-facing error tag names into imperative, actionable student advice
 * starting with `Trọng tâm:` and concrete verbs.
 */
export function toStudentActionableTip(rawTagOrTitle?: string | null): string {
  const raw = String(rawTagOrTitle ?? '').trim();
  if (!raw) {
    return 'Trọng tâm: Đọc kỹ ngữ cảnh và loại trừ bẫy trước khi chốt đáp án.';
  }

  const lower = raw.toLowerCase();

  if (lower.includes('liên tưởng') || lower.includes('cùng chủ đề')) {
    return 'Trọng tâm: Bắt đúng ý trả lời cho câu hỏi, tránh chọn đáp án chỉ chứa từ cùng chủ đề (Part 2).';
  }
  if (lower.includes('bỏ qua khung s–v–o') || lower.includes('nhìn 1 từ trước')) {
    return 'Trọng tâm: Xác định trọn khung Chủ ngữ – Động từ chính của câu trước khi chọn từ loại (Part 5–6).';
  }
  if (lower.includes('lặp từ') || lower.includes('cùng gốc') || lower.includes('cận âm')) {
    return 'Trọng tâm: Cảnh giác phương án lặp lại y nguyên từ trong câu hỏi, ưu tiên câu diễn đạt bằng từ đồng nghĩa.';
  }
  if (lower.includes('gián tiếp')) {
    return 'Trọng tâm: Nghe trọn ý trả lời thực tế của người nói thứ hai thay vì chờ từ khóa Yes/No.';
  }
  if (lower.includes('paraphrase') || lower.includes('đồng nghĩa')) {
    return 'Trọng tâm: Dò cụm từ đồng nghĩa (Paraphrase) giữa câu hỏi và đoạn văn thay vì tìm từng chữ giống hệt.';
  }
  if (lower.includes('suy luận') || lower.includes('ngụ ý')) {
    return 'Trọng tâm: Xâu chuỗi hai chi tiết liên tiếp trong đoạn văn để rút ra kết luận chính xác.';
  }
  if (lower.includes('thì động từ') || lower.includes('chia thì')) {
    return 'Trọng tâm: Khoanh dấu hiệu thời gian và trạng từ trước khi chia thì động từ.';
  }
  if (lower.includes('từ loại') || lower.includes('hậu tố')) {
    return 'Trọng tâm: Xác định vị trí danh/động/tính/trạng từ theo cụm từ xung quanh ô trống.';
  }
  if (lower.includes('liên từ') || lower.includes('giới từ')) {
    return 'Trọng tâm: Phân biệt quan hệ nhân quả, nhượng bộ hay thời gian giữa hai vế trước khi điền.';
  }

  // Fallback tidy-up for arbitrary teacher tags
  const cleaned = raw
    .replace(/^part\s*[\d–-]+[\s·:]*/i, '')
    .replace(/\([^)]*\)/g, '')
    .trim();
  const partBadge = raw.match(/part\s*[\d–-]+/i)?.[0];
  return `Trọng tâm: Luyện xử lý lỗi ${cleaned.toLowerCase()}${partBadge ? ` (${partBadge})` : ''}.`;
}

export interface ChartAxisTwoLine {
  label: string;
  subLabel: string;
}

/**
 * Formats a concise, never-truncated 2-line chart axis label:
 * - Line 1 (`label`, <= 6 chars): e.g. `Part 2`, `Part 5`, `P5+P3`, `Mini`, `BTVN`
 * - Line 2 (`subLabel`): `'Mới'` on latest bar or `'DD/MM'` from `submittedAt`
 */
export function formatChartAxisTwoLine(
  title: string,
  code: string,
  submittedAt?: string | null,
  isLatest = false
): ChartAxisTwoLine {
  const combined = `${code} ${title}`.toLowerCase();
  const detectedParts: number[] = [];
  for (const p of [1, 2, 3, 4, 5, 6, 7]) {
    if (
      new RegExp(`(?:part\\s*${p}|\\bp${p}\\b|p\\d*${p})`, 'i').test(combined) ||
      new RegExp(`part\\s*[1-7]\\s*[-–&+]\\s*${p}`, 'i').test(combined)
    ) {
      detectedParts.push(p);
    }
  }
  // Check explicit combo patterns like P1-2, P3-4, P5-6, P5+P3
  const comboMatch = combined.match(/p\s*(\d)\s*[+&\-–]\s*p?\s*(\d)/i);
  let label = 'BTVN';
  if (comboMatch) {
    label = `P${comboMatch[1]}+P${comboMatch[2]}`;
  } else if (detectedParts.length >= 2) {
    label = `P${detectedParts[0]}+P${detectedParts[1]}`;
  } else if (detectedParts.length === 1) {
    label = `Part ${detectedParts[0]}`;
  } else if (/full\s*test|thi\s*thử|đề\s*chuẩn/i.test(combined)) {
    label = 'Full';
  } else if (/mini.?test|exit|chốt\s*buổi/i.test(combined)) {
    label = 'Mini';
  } else if (/nghe|listening/i.test(combined)) {
    label = 'Nghe';
  } else if (/đọc|reading/i.test(combined)) {
    label = 'Đọc';
  }

  let dateStr = '';
  if (submittedAt) {
    const d = new Date(submittedAt);
    if (!Number.isNaN(d.getTime())) {
      const dd = String(d.getDate()).padStart(2, '0');
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      dateStr = `${dd}/${mo}`;
    }
  }

  const subLabel = isLatest ? 'Mới' : dateStr || 'Gần đây';
  return {
    label: label.slice(0, 6),
    subLabel,
  };
}

/**
 * Formats a concise, readable chart X-axis label (DD/MM or clean skill name),
 * never displaying truncated internal codes like `B1P5-...`.
 */
export function formatChartAxisLabel(
  title: string,
  code: string,
  submittedAt?: string | null
): string {
  if (submittedAt) {
    const d = new Date(submittedAt);
    if (!Number.isNaN(d.getTime())) {
      const dd = String(d.getDate()).padStart(2, '0');
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      return `${dd}/${mo}`;
    }
  }
  return formatChartAxisTwoLine(title, code, null, false).label;
}
