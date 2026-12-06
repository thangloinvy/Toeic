import type { AssignmentType } from '../types';

export interface CleanedStudentTitle {
  title: string;
  sourceTag: string | null;
}

export const STUDENT_ASSIGNMENT_TYPE_META: Record<
  AssignmentType,
  {
    emoji: string;
    label: string;
    fullLabel: string;
    badgeClass: string;
  }
> = {
  weakness_drill: {
    emoji: '⚡',
    label: 'Luyện trúng đích',
    fullLabel: '⚡ Luyện trúng đích',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200/80',
  },
  mini_test: {
    emoji: '🎯',
    label: 'Kiểm tra ngắn',
    fullLabel: '🎯 Kiểm tra ngắn',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200/80',
  },
  full_test: {
    emoji: '🏆',
    label: 'Đề thi chuẩn',
    fullLabel: '🏆 Đề thi chuẩn',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200/80',
  },
  micro_homework: {
    emoji: '📝',
    label: 'Luyện tập nhanh',
    fullLabel: '📝 Luyện tập nhanh',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200/80',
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
    const sourceForParse = working || codeTrimmed || rawTitle;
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
 * Rewrites teacher-facing error tag names into positive, actionable student advice
 * suitable for 2 full lines without mid-word truncation.
 */
export function toStudentActionableTip(rawTagOrTitle?: string | null): string {
  const raw = String(rawTagOrTitle ?? '').trim();
  if (!raw) {
    return 'Mẹo cần rèn: Đọc kỹ ngữ cảnh và loại trừ bẫy trước khi chốt đáp án.';
  }

  const lower = raw.toLowerCase();

  if (lower.includes('bỏ qua khung s–v–o') || lower.includes('nhìn 1 từ trước')) {
    return 'Mẹo cần rèn: Nhìn trọn khung Chủ ngữ – Động từ trước khi chọn từ loại (Part 5–6).';
  }
  if (lower.includes('cận âm') || lower.includes('lặp từ')) {
    return 'Mẹo cần rèn: Cảnh giác bẫy từ phát âm giống hoặc lặp lại chữ trong câu hỏi (Part 2).';
  }
  if (lower.includes('gián tiếp')) {
    return 'Mẹo cần rèn: Tập trung nghe ý trả lời gián tiếp thực tế thay vì chờ từ khóa Yes/No.';
  }
  if (lower.includes('paraphrase') || lower.includes('đồng nghĩa')) {
    return 'Mẹo cần rèn: Tìm cụm từ đồng nghĩa (Paraphrase) giữa câu hỏi và đoạn văn thay vì dò từng chữ.';
  }
  if (lower.includes('suy luận') || lower.includes('ngụ ý')) {
    return 'Mẹo cần rèn: Xâu chuỗi 2 chi tiết liền kề trong đoạn văn để rút ra kết luận chính xác.';
  }
  if (lower.includes('thì động từ') || lower.includes('chia thì')) {
    return 'Mẹo cần rèn: Gạch chân dấu hiệu thời gian trong câu trước khi chia thì động từ.';
  }
  if (lower.includes('từ loại') || lower.includes('hậu tố')) {
    return 'Mẹo cần rèn: Xác định vị trí danh/động/tính/trạng từ theo cấu trúc cụm từ trước ô trống.';
  }
  if (lower.includes('liên từ') || lower.includes('giới từ')) {
    return 'Mẹo cần rèn: Phân biệt nghĩa quan hệ giữa hai vế (nhân quả, nhượng bộ, thời gian) trước khi điền.';
  }

  // Fallback tidy-up for arbitrary teacher tags
  const cleaned = raw
    .replace(/^part\s*[\d–-]+[\s·:]*/i, '')
    .replace(/\([^)]*\)/g, '')
    .trim();
  const partBadge = raw.match(/part\s*[\d–-]+/i)?.[0];
  return `Mẹo cần rèn: ${cleaned}${partBadge ? ` (${partBadge})` : ''}.`;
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
  const combined = `${code} ${title}`.toLowerCase();
  if (/part\s*7|p7/.test(combined)) return 'Part 7';
  if (/part\s*6|p6/.test(combined)) return 'Part 6';
  if (/part\s*5|p5/.test(combined)) return 'Part 5';
  if (/part\s*3|4|p3|p4/.test(combined)) return 'Nghe P3-4';
  if (/part\s*1|2|p1|p2/.test(combined)) return 'Nghe P1-2';
  if (/mini.?test|exit/.test(combined)) return 'Kiểm tra';
  return 'Bài tập';
}
