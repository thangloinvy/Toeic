import { type AssignmentRecord, type AssignmentStatus, type ClassMemberRecord, type ClassRecord, type StudentRecord, type ToeicPart } from '../../../types';
import { normalizeVietnameseText } from '../../../services/audioUrlService';

export const statusLabels = {
  all: 'Tất cả',
  published: 'Đang giao',
  draft: 'Bản nháp',
  archived: 'Lưu trữ',
} as const;

export type StatusFilter = 'all' | AssignmentStatus;

export interface BankViewState {
  section: 'bank' | 'worksheets' | 'distributions' | 'video';
  searchQuery: string;
  statusFilter: StatusFilter;
  selectedFolderKey: string;
  partFilter: ToeicPart | null;
  sortByName: boolean;
  layoutMode: 'list' | 'kanban';
  foldersOpen: boolean;
  page: number;
  selectedAssignmentId: string | null;
  listScrollTop: number;
  previewScrollTop: number;
  windowScrollY: number;
}

export const DEFAULT_BANK_VIEW_STATE: BankViewState = {
  section: 'bank',
  searchQuery: '',
  statusFilter: 'all',
  selectedFolderKey: 'all',
  partFilter: null,
  sortByName: false,
  layoutMode: 'list',
  foldersOpen: false,
  page: 0,
  selectedAssignmentId: null,
  listScrollTop: 0,
  previewScrollTop: 0,
  windowScrollY: 0,
};

const BANK_STATE_PREFIX = 'fc:teacher-bank-state:';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function getDefaultStorage(): StorageLike | undefined {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : undefined;
  } catch {
    return undefined;
  }
}

export function loadBankViewState(
  teacherId: string,
  storage: StorageLike | undefined = getDefaultStorage(),
): BankViewState {
  if (!storage || !teacherId) return { ...DEFAULT_BANK_VIEW_STATE };
  try {
    const raw = storage.getItem(`${BANK_STATE_PREFIX}${teacherId}`);
    if (!raw) return { ...DEFAULT_BANK_VIEW_STATE };
    const parsed = JSON.parse(raw) as Partial<BankViewState> | null;
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_BANK_VIEW_STATE };
    const section =
      parsed.section === 'worksheets' ||
      parsed.section === 'distributions' ||
      parsed.section === 'video'
        ? parsed.section
        : 'bank';
    const statusFilter: StatusFilter =
      parsed.statusFilter === 'published' || parsed.statusFilter === 'draft' || parsed.statusFilter === 'archived'
        ? parsed.statusFilter
        : 'all';
    const layoutMode = parsed.layoutMode === 'kanban' ? 'kanban' : 'list';
    const partFilter =
      typeof parsed.partFilter === 'number' && parsed.partFilter >= 1 && parsed.partFilter <= 7
        ? (parsed.partFilter as ToeicPart)
        : null;
    return {
      section,
      searchQuery: typeof parsed.searchQuery === 'string' ? parsed.searchQuery : '',
      statusFilter,
      selectedFolderKey: typeof parsed.selectedFolderKey === 'string' && parsed.selectedFolderKey ? parsed.selectedFolderKey : 'all',
      partFilter,
      sortByName: Boolean(parsed.sortByName),
      layoutMode,
      foldersOpen: Boolean(parsed.foldersOpen),
      page: typeof parsed.page === 'number' && parsed.page >= 0 && Number.isFinite(parsed.page) ? Math.floor(parsed.page) : 0,
      selectedAssignmentId: typeof parsed.selectedAssignmentId === 'string' && parsed.selectedAssignmentId ? parsed.selectedAssignmentId : null,
      listScrollTop: typeof parsed.listScrollTop === 'number' && parsed.listScrollTop >= 0 ? parsed.listScrollTop : 0,
      previewScrollTop: typeof parsed.previewScrollTop === 'number' && parsed.previewScrollTop >= 0 ? parsed.previewScrollTop : 0,
      windowScrollY: typeof parsed.windowScrollY === 'number' && parsed.windowScrollY >= 0 ? parsed.windowScrollY : 0,
    };
  } catch {
    return { ...DEFAULT_BANK_VIEW_STATE };
  }
}

export function saveBankViewState(
  teacherId: string,
  state: BankViewState,
  storage: StorageLike | undefined = getDefaultStorage(),
): void {
  if (!storage || !teacherId) return;
  try {
    storage.setItem(`${BANK_STATE_PREFIX}${teacherId}`, JSON.stringify(state));
  } catch {
    // Ignore quota or privacy-mode storage errors.
  }
}

export function audienceLabel(
  assignment: Pick<AssignmentRecord, 'target_class_ids' | 'student_id' | 'assigned_student_ids'>,
  classes: readonly ClassRecord[],
  students: readonly StudentRecord[],
  members: readonly ClassMemberRecord[] = [],
) {
  const names = (assignment.target_class_ids ?? []).map(id =>
    classes.find(c => c.id === id)?.name ?? 'Lớp không còn trong danh sách'
  );
  const individual = new Set(assignment.assigned_student_ids);
  if (assignment.student_id) individual.add(assignment.student_id);
  // Some saved class assignments also include a snapshot of their roster.
  if (names.length && individual.size) {
    for (const m of members) {
      if (assignment.target_class_ids?.includes(m.class_id)) individual.delete(m.student_id);
    }
  }
  for (const id of individual) {
    names.push(students.find(s => s.id === id)?.name ?? 'Học sinh không còn trong danh sách');
  }
  return names.join(', ') || 'Tất cả học sinh';
}

export function matchesClass(a: AssignmentRecord, classId: string, memberIds: Set<string> | null) {
  if (!memberIds) return true;
  if (a.target_class_ids?.includes(classId) ||
    (a.student_id && memberIds.has(a.student_id)) ||
    a.assigned_student_ids?.some(id => memberIds.has(id))) return true;
  return !a.student_id && !a.target_class_ids?.length && !a.assigned_student_ids?.length;
}

export function filterBank(
  rows: readonly AssignmentRecord[],
  folder: string,
  subtree: Set<string> | null,
  query: string,
  status: StatusFilter,
  audiences: ReadonlyMap<string, string>,
) {
  const normalized = normalizeVietnameseText(query);
  const counts = { all: 0, published: 0, draft: 0, archived: 0 };
  const without = { folder: 0, query: 0, status: 0 };
  const results = rows.filter(a => {
    const state = a.status ?? 'published';
    const matchesFolder = folder === 'unassigned' ? !a.folder_id
      : !subtree || Boolean(a.folder_id && subtree.has(a.folder_id));
    const matchesQuery = !normalized || normalizeVietnameseText(
      [a.title, a.code, audiences.get(a.id)].join(' ')
    ).includes(normalized);
    const matchesStatus = status === 'all' || state === status;
    if (matchesQuery && matchesStatus) without.folder++;
    if (matchesFolder && matchesStatus) without.query++;
    if (matchesFolder && matchesQuery) {
      without.status++;
      counts.all++;
      counts[state]++;
      return matchesStatus;
    }
    return false;
  });
  return { results, counts, without };
}
