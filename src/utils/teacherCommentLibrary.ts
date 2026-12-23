export interface TeacherCommentTemplate {
  id: string;
  text: string;
  category?: string;
  isDefault: boolean;
  createdAt?: string;
}

export const TEACHER_COMMENT_LIBRARY_STORAGE_KEY = 'fc_teacher_comment_library_v1';

export const DEFAULT_TEACHER_COMMENT_TEMPLATES: readonly TeacherCommentTemplate[] = [
  {
    id: 'default-evidence',
    text: 'Thiếu dẫn chứng từ bài đọc.',
    category: 'Đọc hiểu',
    isDefault: true,
  },
  {
    id: 'default-paraphrase',
    text: 'Cần diễn đạt lại bằng từ của mình.',
    category: 'Diễn đạt',
    isDefault: true,
  },
  {
    id: 'default-tense',
    text: 'Chú ý chia thì động từ.',
    category: 'Ngữ pháp',
    isDefault: true,
  },
  {
    id: 'default-develop',
    text: 'Ý tưởng tốt nhưng cần phát triển thêm.',
    category: 'Nội dung',
    isDefault: true,
  },
  {
    id: 'default-complete',
    text: 'Câu trả lời chính xác và đầy đủ.',
    category: 'Khen ngợi',
    isDefault: true,
  },
];

function getDefaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore storage access errors (private browsing, SSR, etc.)
  }
  return null;
}

function normalizeTemplateText(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

function makeCustomId(): string {
  return `tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function loadTeacherCommentLibrary(
  storage?: Pick<Storage, 'getItem'> | null
): TeacherCommentTemplate[] {
  const store = storage === undefined ? getDefaultStorage() : storage;
  const defaults = DEFAULT_TEACHER_COMMENT_TEMPLATES.map((t) => ({ ...t }));
  if (!store) return defaults;

  try {
    const raw = store.getItem(TEACHER_COMMENT_LIBRARY_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return defaults;

    const seen = new Set(defaults.map((d) => d.text.toLocaleLowerCase('vi')));
    const custom: TeacherCommentTemplate[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      if (obj.isDefault === true) continue;
      const text = typeof obj.text === 'string' ? normalizeTemplateText(obj.text) : '';
      if (!text) continue;
      const key = text.toLocaleLowerCase('vi');
      if (seen.has(key)) continue;
      seen.add(key);
      custom.push({
        id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : makeCustomId(),
        text,
        category:
          typeof obj.category === 'string' && obj.category.trim()
            ? obj.category.trim()
            : undefined,
        isDefault: false,
        createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : undefined,
      });
    }
    return [...custom, ...defaults];
  } catch {
    return defaults;
  }
}

export function saveTeacherCommentLibrary(
  items: readonly TeacherCommentTemplate[],
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) return;
  try {
    const customOnly = items.filter((item) => !item.isDefault);
    store.setItem(TEACHER_COMMENT_LIBRARY_STORAGE_KEY, JSON.stringify(customOnly));
  } catch {
    // ignore storage quota errors
  }
}

export function addCommentTemplate(
  items: readonly TeacherCommentTemplate[],
  text: string,
  category?: string
): TeacherCommentTemplate[] {
  const clean = normalizeTemplateText(text);
  if (!clean) return [...items];
  const lower = clean.toLocaleLowerCase('vi');
  if (items.some((item) => item.text.toLocaleLowerCase('vi') === lower)) {
    return [...items];
  }
  const entry: TeacherCommentTemplate = {
    id: makeCustomId(),
    text: clean,
    category: category?.trim() || undefined,
    isDefault: false,
    createdAt: new Date().toISOString(),
  };
  return [entry, ...items];
}

export function updateCommentTemplate(
  items: readonly TeacherCommentTemplate[],
  id: string,
  text: string
): TeacherCommentTemplate[] {
  const clean = normalizeTemplateText(text);
  if (!clean) return [...items];
  const lower = clean.toLocaleLowerCase('vi');
  const duplicateOther = items.some(
    (item) => item.id !== id && item.text.toLocaleLowerCase('vi') === lower
  );
  if (duplicateOther) return [...items];
  return items.map((item) =>
    item.id === id && !item.isDefault ? { ...item, text: clean } : item
  );
}

export function removeCommentTemplate(
  items: readonly TeacherCommentTemplate[],
  id: string
): TeacherCommentTemplate[] {
  return items.filter((item) => item.isDefault || item.id !== id);
}

export function insertCommentTemplateText(
  currentComment: string,
  templateText: string
): string {
  const cleanTemplate = templateText.trim();
  if (!cleanTemplate) return currentComment;
  const trimmedCurrent = currentComment.trim();
  if (!trimmedCurrent) return cleanTemplate;
  const lines = trimmedCurrent
    .split(/\n+/)
    .map((line) => line.replace(/^[•\-*]\s*/, '').trim().toLocaleLowerCase('vi'));
  if (lines.includes(cleanTemplate.toLocaleLowerCase('vi'))) {
    return currentComment;
  }
  return `${trimmedCurrent}\n${cleanTemplate}`;
}
