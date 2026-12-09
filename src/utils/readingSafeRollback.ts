import type {
  ReadingSectionRecord,
  ReadingSubmissionRecord,
} from '../types/reading';

export const ELLIS_ISLAND_CANONICAL_TITLES: readonly string[] = [
  'Think Ahead',
  'Chapter 1',
  'Chapter 2',
  'Chapter 3',
  'Chapter 4',
  'Chapter 5',
  'Chapter 6',
  'Chapter 7',
  'Chapter 8',
  'Chapter 9',
  'Focus on Vocabulary',
  'Focus on Language',
  'Discussion',
  'Project',
];

const ELLIS_CANONICAL_SET = new Set(
  ELLIS_ISLAND_CANONICAL_TITLES.map((t) => normalizeSectionTitleKey(t))
);

export function normalizeSectionTitleKey(title: string): string {
  return String(title ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export interface SectionRollbackAudit {
  section: ReadingSectionRecord;
  submissionCount: number;
  studentNames: string[];
  isProtected: boolean;
  hasMarkdownContent: boolean;
  isExtraBeyondEllisCanonical: boolean;
}

/**
 * Kiểm toán toàn bộ chương/mục của 1 đầu sách trước khi hoàn tác hoặc tách sách:
 * - Bất kỳ mục nào đã có >= 1 bài nộp/nháp của học sinh (như Huy) đều gắn `isProtected = true`.
 * - Đánh dấu các mục dư/lạ ngoài 14 mục gốc của Ellis Island (hoặc mục trùng lặp thứ 2 trở đi).
 */
export function auditBookSectionsForRollback(
  sections: ReadingSectionRecord[],
  submissions: ReadingSubmissionRecord[],
  students: Array<{ id: string; name: string }>
): SectionRollbackAudit[] {
  const studentNameById = new Map(
    students.map((s) => [s.id, s.name?.trim() || 'Học viên'])
  );

  const subsBySecId = new Map<string, ReadingSubmissionRecord[]>();
  for (const sub of submissions) {
    const arr = subsBySecId.get(sub.section_id) ?? [];
    arr.push(sub);
    subsBySecId.set(sub.section_id, arr);
  }

  const sortedSections = [...sections].sort(
    (a, b) => a.sort_order - b.sort_order
  );
  const seenCanonicalKeys = new Set<string>();

  return sortedSections.map((section) => {
    const secSubs = subsBySecId.get(section.id) ?? [];
    const nameSet = new Set<string>();
    for (const sub of secSubs) {
      const name = studentNameById.get(sub.student_id) ?? 'Học viên';
      nameSet.add(name);
    }

    const submissionCount = secSubs.length;
    const isProtected = submissionCount > 0;
    const hasMarkdownContent = Boolean(section.content_markdown?.trim());

    const normTitle = normalizeSectionTitleKey(section.title);
    let isExtraBeyondEllisCanonical = false;
    if (!ELLIS_CANONICAL_SET.has(normTitle)) {
      isExtraBeyondEllisCanonical = true;
    } else if (seenCanonicalKeys.has(normTitle)) {
      // Bản trùng lặp của cùng 1 tên chuẩn (VD bị nối thêm Chapter 1 thứ 2)
      isExtraBeyondEllisCanonical = true;
    } else {
      seenCanonicalKeys.add(normTitle);
    }

    return {
      section,
      submissionCount,
      studentNames: Array.from(nameSet),
      isProtected,
      hasMarkdownContent,
      isExtraBeyondEllisCanonical,
    };
  });
}

/**
 * Chọn danh sách ID chương an toàn để hoàn tác/tách ra.
 * BẤT BIẾN: KHÔNG BAO GIỜ trả về bất kỳ section nào có `isProtected === true`.
 */
export function selectSafeRollbackSectionIds(
  audits: SectionRollbackAudit[],
  mode: 'ellis_extras' | 'with_markdown'
): string[] {
  return audits
    .filter((a) => {
      if (a.isProtected) return false;
      if (mode === 'ellis_extras') return a.isExtraBeyondEllisCanonical;
      return a.hasMarkdownContent;
    })
    .map((a) => a.section.id);
}
